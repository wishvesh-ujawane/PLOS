import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as approvePost } from "@/app/api/ai-actions/[id]/approve/route";
import { POST as planPost } from "@/app/api/goals/[id]/plan/route";
import { POST as habitsPost } from "@/app/api/habits/route";
import { POST as suggestPost } from "@/app/api/planning/templates/suggest/route";
import { addDays, fromDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { setFakeResponder } from "@/server/ai/providers/fake";
import { AiError } from "@/server/ai/types";
import { proposeAction } from "@/server/approvals/service";
import { createSession } from "@/server/auth/session";
import { nextWeekday } from "@/server/goals/plan-rules";
import { habitStatuses } from "@/server/habits/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";

/** Autopilot R2a (PRD FR-GOL-04, FR-HAB-02, FR-PLN-11) with the fake AI provider. */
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
      method: opts.method ?? "POST",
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

interface Proposals {
  proposals: Array<{ id: string; type: string; title: string; proposal: Record<string, unknown> }>;
  aiStatus: "OK" | "FALLBACK";
}

const approve = (id: string) => call(approvePost, { body: {}, params: { id } });

async function learningGoal(title = "Pass CCAR-P") {
  const pillar = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "LEARNING" } });
  return prisma.goal.create({
    data: {
      userId,
      title,
      pillarId: pillar.id,
      horizon: "SHORT",
      targetDate: new Date(`${addDays(today, 30)}T00:00:00Z`),
    },
  });
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "autopilot@example.test", passwordHash: "x" } })
  ).id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("goal planner (FR-GOL-04)", () => {
  it("proposes criteria, a repeating task, a habit and a milestone, each applied on approval", async () => {
    const goal = await learningGoal();
    const res = await call<Proposals>(planPost, { params: { id: goal.id } });
    expect(res.status).toBe(200);
    expect(res.json.data.aiStatus).toBe("OK");
    const byType = (t: string) => res.json.data.proposals.filter((p) => p.type === t);
    expect(byType("goal_criterion.create")).toHaveLength(2);
    expect(byType("habit.create")).toHaveLength(1);
    expect(byType("task.create")).toHaveLength(2);

    for (const p of res.json.data.proposals) expect((await approve(p.id)).status).toBe(200);

    const criteria = await prisma.goalCriterion.findMany({ where: { goalId: goal.id } });
    expect(criteria.map((c) => c.text).sort()).toEqual([
      "Finished the first full run-through",
      "Kept it up for 4 weeks",
    ]);
    const tasks = await prisma.task.findMany({ where: { userId, goalId: goal.id } });
    const weekly = tasks.find((t) => t.repeatRule === "WEEKLY")!;
    expect(weekly.title).toBe("Practice session");
    expect(fromDbDate(weekly.dueDate!)).toBe(nextWeekday(today, 6));
    expect(weekly.estimateMin).toBe(45);
    expect(weekly.pillarId).toBe(goal.pillarId);
    const milestone = tasks.find((t) => t.repeatRule === "NONE")!;
    expect(fromDbDate(milestone.dueDate!)).toBe(addDays(today, 14));
    const habit = await prisma.habit.findFirstOrThrow({ where: { userId } });
    expect(habit).toMatchObject({
      title: "10 minutes of prep",
      daysOfWeek: [1, 3, 5],
      timeMin: 450,
    });
    expect(habit.pillarId).toBe(goal.pillarId);
  });

  it("planning again replaces the undecided proposals", async () => {
    const goal = await learningGoal();
    const first = await call<Proposals>(planPost, { params: { id: goal.id } });
    const second = await call<Proposals>(planPost, { params: { id: goal.id } });
    expect(second.json.data.proposals).toHaveLength(first.json.data.proposals.length);
    const old = await prisma.aiAction.findMany({
      where: { id: { in: first.json.data.proposals.map((p) => p.id) } },
    });
    expect(old.every((a) => a.status === "EXPIRED")).toBe(true);
  });

  it("plans a goal as soon as the owner approves it", async () => {
    const action = await proposeAction(userId, {
      type: "goal.create",
      payload: { title: "Run a 10K", pillarKey: "HEALTH" },
      sourceType: "CHAT_MESSAGE",
    });
    expect((await approve(action!.id)).status).toBe(200);
    const goal = await prisma.goal.findFirstOrThrow({ where: { userId, title: "Run a 10K" } });
    const pending = await prisma.aiAction.count({
      where: { userId, sourceType: "GOAL_PLAN", sourceId: goal.id, status: "PENDING" },
    });
    expect(pending).toBeGreaterThan(0);
  });

  it("offers a weekly check-in when the AI is down, and refuses finished goals", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const goal = await learningGoal();
    const res = await call<Proposals>(planPost, { params: { id: goal.id } });
    expect(res.json.data.aiStatus).toBe("FALLBACK");
    expect(res.json.data.proposals.map((p) => p.title)).toEqual(["Check progress on: Pass CCAR-P"]);

    await prisma.goal.update({ where: { id: goal.id }, data: { completedAt: new Date() } });
    const done = await call(planPost, { params: { id: goal.id } });
    expect(done.status).toBe(409);
  });
});

describe("routine designer (FR-PLN-11)", () => {
  it("proposes changes that fit, and applies each on approval", async () => {
    const res = await call<Proposals>(suggestPost);
    expect(res.status).toBe(200);
    // The fake's third change clashes with dinner and is dropped.
    expect(res.json.data.proposals.map((p) => p.title)).toEqual([
      "Add 'Call parents' 6:00 PM–6:30 PM on Saturdays",
      "Move 'Learning block' to 11:30 AM–1:30 PM on Saturdays",
    ]);
    for (const p of res.json.data.proposals) expect((await approve(p.id)).status).toBe(200);
    const saturday = await prisma.templateBlock.findMany({
      where: { userId, workMode: "SATURDAY" },
    });
    expect(saturday.find((b) => b.title === "Call parents")).toMatchObject({
      startMin: 1080,
      endMin: 1110,
      kind: "PERSONAL",
    });
    expect(saturday.find((b) => b.title === "Learning block")).toMatchObject({
      startMin: 690,
      endMin: 810,
    });
  });

  it("rechecks a change against the routine when it's approved", async () => {
    const stale = await proposeAction(userId, {
      type: "routine.block",
      payload: {
        op: "add",
        workMode: "SATURDAY",
        title: "Reading",
        kind: "PERSONAL",
        startMin: 19 * 60 + 30,
        endMin: 20 * 60,
      },
      sourceType: "ROUTINE",
    });
    const res = await approve(stale!.id);
    expect(res.status).toBe(409);
    expect(await prisma.aiAction.findUnique({ where: { id: stale!.id } })).toMatchObject({
      status: "PENDING",
    });
  });

  it("without the AI, gives habits with a time a block on their days", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const created = await call<{ id: string }>(habitsPost, {
      body: { title: "Call parents", daysOfWeek: [6], timeMin: 18 * 60 },
    });
    expect(created.status).toBe(201);
    const res = await call<Proposals>(suggestPost);
    expect(res.json.data.aiStatus).toBe("FALLBACK");
    expect(res.json.data.proposals).toHaveLength(1);
    expect(res.json.data.proposals[0]!.proposal).toMatchObject({
      workMode: "SATURDAY",
      startMin: 1080,
      endMin: 1110,
      habitId: created.json.data.id,
    });
  });
});

describe("habit schedule (FR-HAB-02)", () => {
  it("saves days and a time, and is due only on its days", async () => {
    const res = await call<{ daysOfWeek: number[]; timeMin: number }>(habitsPost, {
      body: { title: "Weekend long walk", daysOfWeek: [7, 6], timeMin: 7 * 60 },
    });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({ daysOfWeek: [6, 7], timeMin: 420 });
    const saturday = nextWeekday(today, 6);
    const monday = nextWeekday(today, 1);
    expect((await habitStatuses(userId, { today: saturday }))[0]!.dueToday).toBe(true);
    expect((await habitStatuses(userId, { today: monday }))[0]!.dueToday).toBe(false);

    const bad = await call(habitsPost, { body: { title: "Bad", daysOfWeek: [8], timeMin: 1440 } });
    expect(bad.status).toBe(422);
  });
});
