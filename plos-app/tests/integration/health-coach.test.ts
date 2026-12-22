import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as approvePost } from "@/app/api/ai-actions/[id]/approve/route";
import { GET as goalGet } from "@/app/api/goals/[id]/route";
import { POST as goalsPost } from "@/app/api/goals/route";
import { GET as coachGet, POST as coachPost } from "@/app/api/health/coach/route";
import { addDays, todayIst, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { setFakeResponder } from "@/server/ai/providers/fake";
import { runTool } from "@/server/ai/tools";
import { AiError } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";
import { saveCheckIn } from "@/server/health/service";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";

/** 11.5 Health coach, health nudges, health-metric goals and the chat tool (fake AI). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
const today = todayIst();

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string> } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return { status: res.status, json: (await res.json()) as { data: T; error?: { code: string } } };
}

interface Coach {
  proposals: Array<{ id: string; title: string; approvalType: string }>;
  aiStatus?: "OK" | "FALLBACK";
}

async function log(
  daysAgo: number,
  metric: "SLEEP_HOURS" | "WORKOUT_MIN" | "WEIGHT_KG",
  value: number,
) {
  await prisma.healthLog.create({
    data: { userId, date: toDbDate(addDays(today, -daysAgo)), metric, value },
  });
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "hc@example.test", passwordHash: "x" } })).id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("health coach (FR-HLT-05)", () => {
  it("proposes habit steps that wait for approval; approving one adds a Health habit", async () => {
    const res = await call<Coach>(coachPost, { method: "POST" });
    expect(res.json.data.aiStatus).toBe("OK");
    expect(res.json.data.proposals).toHaveLength(2);
    expect(res.json.data.proposals[0]).toMatchObject({ approvalType: "HEALTH" });
    expect(await prisma.habit.count({ where: { userId } })).toBe(0);

    const listed = await call<Coach>(coachGet);
    expect(listed.json.data.proposals).toHaveLength(2);

    const step = res.json.data.proposals[0]!;
    await call(approvePost, { method: "POST", params: { id: step.id }, body: {} });
    const habit = await prisma.habit.findFirstOrThrow({
      where: { userId },
      include: { pillar: true },
    });
    expect(habit).toMatchObject({ title: step.title });
    expect(habit.pillar?.key).toBe("HEALTH");
  });

  it("drops steps that touch medicines or diagnoses, and falls back to rules when the AI fails", async () => {
    setFakeResponder(() => ({
      content: JSON.stringify({
        steps: [
          { title: "Increase your dose of vitamin D", reason: "Your levels may be low." },
          { title: "A 15-minute stretch before bed", reason: "Helps you unwind." },
        ],
      }),
      toolCalls: [],
      tokensIn: 10,
      tokensOut: 10,
    }));
    const guarded = await call<Coach>(coachPost, { method: "POST" });
    expect(guarded.json.data.proposals.map((p) => p.title)).toEqual([
      "A 15-minute stretch before bed",
    ]);

    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const fallback = await call<Coach>(coachPost, { method: "POST" });
    expect(fallback.json.data.aiStatus).toBe("FALLBACK");
    // No logs yet: start with the check-in and a walk.
    expect(fallback.json.data.proposals.map((p) => p.title)).toEqual([
      "Do the evening check-in",
      "A 20-minute walk after dinner",
    ]);
  });
});

describe("health nudges (PRD §8.6)", () => {
  it("raises no-check-in, no-workout, low-sleep, missed-dose and checkup-due nudges", async () => {
    for (const d of [8, 7, 6, 5]) await log(d, "SLEEP_HOURS", 5.5);
    await log(6, "WORKOUT_MIN", 30);
    for (const d of [4, 3]) await log(d, "SLEEP_HOURS", 6);
    const med = await prisma.medication.create({
      data: {
        userId,
        name: "Vitamin D",
        dose: "1 tablet",
        timesMin: [480],
        startDate: toDbDate(today),
      },
    });
    await prisma.medicationDose.create({
      data: {
        userId,
        medicationId: med.id,
        scheduledFor: new Date(Date.now() - 3 * 3600_000),
        status: "MISSED",
      },
    });
    await prisma.checkup.create({
      data: { userId, type: "Dental", nextDueOn: toDbDate(addDays(today, 2)) },
    });

    await runNudgeDetectors(userId);
    const kinds = (await prisma.nudge.findMany({ where: { userId } })).map((n) => n.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "checkup_due",
        "dose_missed",
        "health_low_sleep",
        "health_no_checkin",
        "health_no_workout",
      ]),
    );
  });
});

describe("goals measured by a health metric (FR-GOL-01)", () => {
  it("measures a weight goal from its starting value, and a sleep goal by the 7-day average", async () => {
    await log(10, "WEIGHT_KG", 80);
    const weight = await call<{ id: string; progress: number }>(goalsPost, {
      method: "POST",
      body: {
        title: "Reach 75 kg",
        measure: "HEALTH_METRIC",
        healthMetric: "WEIGHT_KG",
        targetValue: 75,
      },
    });
    expect(weight.status).toBe(201);
    expect(weight.json.data.progress).toBe(0);
    await log(0, "WEIGHT_KG", 77.5);
    const after = await prisma.goal.findUniqueOrThrow({ where: { id: weight.json.data.id } });
    expect(after.currentValue?.toNumber()).toBe(80);
    const read = await call<{ progress: number; currentValue: number }>(goalGet, {
      params: { id: weight.json.data.id },
    });
    expect(read.json.data).toMatchObject({ progress: 50, currentValue: 77.5 });

    for (const [d, v] of [
      [2, 6],
      [1, 7],
      [0, 8],
    ] as const)
      await log(d, "SLEEP_HOURS", v);
    const sleep = await call<{ progress: number; currentValue: number }>(goalsPost, {
      method: "POST",
      body: {
        title: "Sleep 8 hours",
        measure: "HEALTH_METRIC",
        healthMetric: "SLEEP_HOURS",
        targetValue: 8,
      },
    });
    expect(sleep.json.data).toMatchObject({ currentValue: 7, progress: 88 });

    const missing = await call(goalsPost, {
      method: "POST",
      body: { title: "No metric", measure: "HEALTH_METRIC", targetValue: 8 },
    });
    expect(missing.json.error?.code).toBe("VALIDATION_FAILED");
  });
});

describe("a health goal set before anything was logged (D-19)", () => {
  it("stays at 0% and starts from the first check-in", async () => {
    const goal = await call<{ id: string; progress: number }>(goalsPost, {
      method: "POST",
      body: {
        title: "Reach 75 kg",
        measure: "HEALTH_METRIC",
        healthMetric: "WEIGHT_KG",
        targetValue: 75,
      },
    });
    expect(goal.json.data.progress).toBe(0);
    const read = async () =>
      (await call<{ progress: number }>(goalGet, { params: { id: goal.json.data.id } })).json.data
        .progress;

    // The first weight is the start, not "already past 75".
    await saveCheckIn(userId, today, { weightKg: 80 });
    expect(await read()).toBe(0);
    const stored = await prisma.goal.findUniqueOrThrow({ where: { id: goal.json.data.id } });
    expect(stored.currentValue?.toNumber()).toBe(80);
    await saveCheckIn(userId, today, { weightKg: 77.5 });
    expect(await read()).toBe(50);
  });
});

describe("chat tool get_health_summary", () => {
  it("answers only in health conversations", async () => {
    await log(0, "SLEEP_HOURS", 7);
    const call = { id: "c1", name: "get_health_summary", arguments: "{}" };
    expect(JSON.parse(await runTool(userId, call))).toEqual({ error: "Unknown tool." });
    const out = JSON.parse(await runTool(userId, call, new Date(), { health: true })) as {
      averageSleepHours: number;
    };
    expect(out.averageSleepHours).toBe(7);
  });
});
