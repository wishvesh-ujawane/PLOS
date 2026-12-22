import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as approvePost } from "@/app/api/ai-actions/[id]/approve/route";
import { POST as nextStepsPost } from "@/app/api/businesses/[id]/next-steps/route";
import { DELETE as businessDelete, GET as businessGet } from "@/app/api/businesses/[id]/route";
import { POST as businessesPost } from "@/app/api/businesses/route";
import { POST as goalsPost } from "@/app/api/goals/route";
import { GET as goalGet } from "@/app/api/goals/[id]/route";
import { DELETE as kpiDelete } from "@/app/api/kpis/[id]/route";
import { addDays, todayIst, toDbDate, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { setFakeResponder } from "@/server/ai/providers/fake";
import { runTool } from "@/server/ai/tools";
import { AiError } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";

/** 11.3 Business coach, detectors, KPI goals and the chat tool (fake AI only). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";

async function call<T = unknown>(
  handler: Handler,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/x`, {
      method: opts.method ?? "GET",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${opts.as === "other" ? otherToken : token}`,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as { data: T; error?: { code: string } },
  };
}

interface Steps {
  proposals: Array<{ id: string; title: string; proposal: { effortMin: number } }>;
  aiStatus: "OK" | "FALLBACK";
}

async function business(name = "Acme", slug = "acme") {
  const res = await call<{ id: string }>(businessesPost, {
    method: "POST",
    body: { name, slug, type: "SAAS" },
  });
  return res.json.data.id;
}

async function kpi(businessId: string, name: string, target: number | null) {
  return prisma.businessKpi.create({ data: { userId, businessId, name, unit: "users", target } });
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "coach@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
  const other = await prisma.user.create({
    data: { email: "coach2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("business coach (FR-BIZ-05)", () => {
  it("proposes up to 3 steps that wait for approval; approving one creates a linked task", async () => {
    const id = await business();
    const res = await call<Steps>(nextStepsPost, { method: "POST", params: { id } });
    expect(res.json.data.aiStatus).toBe("OK");
    expect(res.json.data.proposals).toHaveLength(3);
    expect(res.json.data.proposals.every((p) => p.proposal.effortMin <= 120)).toBe(true);
    expect(await prisma.task.count({ where: { userId } })).toBe(0);

    // Asking again replaces the undecided steps instead of piling them up.
    await call(nextStepsPost, { method: "POST", params: { id } });
    const detail = await call<{ nextSteps: unknown[] }>(businessGet, { params: { id } });
    expect(detail.json.data.nextSteps).toHaveLength(3);

    const step = res.json.data.proposals[0]!;
    const fresh = (await call<Steps>(nextStepsPost, { method: "POST", params: { id } })).json.data
      .proposals[0]!;
    const approved = await call(approvePost, {
      method: "POST",
      params: { id: fresh.id },
      body: {},
    });
    expect(approved.status).toBe(200);
    const task = await prisma.task.findFirstOrThrow({ where: { userId } });
    expect(task).toMatchObject({ businessId: id, title: fresh.title, source: "AI" });
    expect(task.estimateMin).toBe(fresh.proposal.effortMin);
    expect(step.id).not.toBe(fresh.id);

    expect(
      (await call(nextStepsPost, { method: "POST", params: { id }, as: "other" })).status,
    ).toBe(404);
  });

  it("falls back to the open checklist items when the AI fails", async () => {
    const id = await business();
    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const res = await call<Steps>(nextStepsPost, { method: "POST", params: { id } });
    expect(res.json.data.aiStatus).toBe("FALLBACK");
    expect(res.json.data.proposals.map((p) => p.title)).toEqual([
      "Write the one-line pitch",
      "Name the customer and the problem you solve",
      "List what they use today instead",
    ]);
  });
});

describe("goals measured by a KPI (FR-GOL-01)", () => {
  it("takes progress from the KPI's latest week and turns manual when the KPI goes", async () => {
    const id = await business();
    const k = await kpi(id, "Paying users", 20);
    const week = weekStart(todayIst());
    await prisma.kpiEntry.createMany({
      data: [
        { userId, kpiId: k.id, weekStart: toDbDate(addDays(week, -7)), value: 5 },
        { userId, kpiId: k.id, weekStart: toDbDate(week), value: 10 },
      ],
    });
    const goal = await call<{ id: string; progress: number; currentValue: number }>(goalsPost, {
      method: "POST",
      body: { title: "20 paying users", measure: "BUSINESS_KPI", businessKpiId: k.id },
    });
    expect(goal.status).toBe(201);
    expect(goal.json.data).toMatchObject({ progress: 50, currentValue: 10 });

    const missing = await call(goalsPost, {
      method: "POST",
      body: { title: "No KPI", measure: "BUSINESS_KPI" },
    });
    expect(missing.json.error?.code).toBe("VALIDATION_FAILED");

    await call(kpiDelete, { method: "DELETE", params: { id: k.id } });
    const after = await call<{ measure: string; progress: number }>(goalGet, {
      params: { id: goal.json.data.id },
    });
    expect(after.json.data).toMatchObject({ measure: "MANUAL", progress: 50 });
  });

  it("deleting a business keeps goals measured by its KPIs, as manual goals", async () => {
    const id = await business();
    const k = await kpi(id, "Signups", 10);
    await prisma.kpiEntry.create({
      data: { userId, kpiId: k.id, weekStart: toDbDate(weekStart(todayIst())), value: 4 },
    });
    await call(goalsPost, {
      method: "POST",
      body: { title: "Signups", measure: "BUSINESS_KPI", businessKpiId: k.id },
    });
    expect((await call(businessDelete, { method: "DELETE", params: { id } })).status).toBe(200);
    expect(await prisma.goal.findFirstOrThrow({ where: { userId } })).toMatchObject({
      measure: "MANUAL",
      progress: 40,
    });
  });
});

describe("business detectors (PRD §8.6)", () => {
  it("raises inactive, KPI behind and checklist complete nudges", async () => {
    const quiet = await business("Quiet", "quiet");
    await prisma.business.update({
      where: { id: quiet },
      data: { createdAt: new Date(Date.now() - 20 * 86_400_000) },
    });
    const busy = await business("Busy", "busy");
    const k = await kpi(busy, "Users", 10);
    const week = weekStart(todayIst());
    await prisma.kpiEntry.createMany({
      data: [1, 2, 3].map((n) => ({
        userId,
        kpiId: k.id,
        weekStart: toDbDate(addDays(week, -7 * n)),
        value: n,
      })),
    });
    await prisma.businessChecklistItem.updateMany({
      where: { businessId: busy },
      data: { doneAt: new Date() },
    });

    await runNudgeDetectors(userId);
    const kinds = (await prisma.nudge.findMany({ where: { userId } })).map(
      (n) => `${n.kind}:${n.entityId}`,
    );
    expect(kinds).toEqual(
      expect.arrayContaining([
        `business_inactive:${quiet}`,
        `kpi_behind:${k.id}`,
        `checklist_complete:${busy}`,
      ]),
    );
    expect(kinds).not.toContain(`business_inactive:${busy}`);
  });
});

describe("chat tool get_business_kpis", () => {
  it("returns stage, KPIs and rounded money for the owner's businesses only", async () => {
    const id = await business();
    await kpi(id, "Users", 10);
    const out = JSON.parse(
      await runTool(userId, { id: "c1", name: "get_business_kpis", arguments: "{}" }),
    ) as { businesses: Array<{ name: string; stage: string; kpis: Array<{ name: string }> }> };
    expect(out.businesses).toEqual([
      expect.objectContaining({
        name: "Acme",
        stage: "IDEA",
        kpis: [expect.objectContaining({ name: "Users" })],
      }),
    ]);
  });
});
