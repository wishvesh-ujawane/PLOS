import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as actRoute } from "@/app/api/nudges/[id]/act/route";
import { POST as dismissRoute } from "@/app/api/nudges/[id]/dismiss/route";
import { GET as nudgesGet } from "@/app/api/nudges/route";
import { addDays, toDbDate, todayIst, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { fakeResult, setFakeResponder } from "@/server/ai/providers/fake";
import { createSession } from "@/server/auth/session";
import type { Detector } from "@/server/nudges/detectors";
import { runNudgeDetectors } from "@/server/nudges/service";

/** IMPLEMENTATION-PLAN 5.3: nudges framework. */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; params?: Record<string, string>; cookie?: string } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
      method: opts.method ?? "POST",
      headers: { origin: ORIGIN, cookie: `plos_session=${opts.cookie ?? token}` },
    }),
    opts.params ? { params: Promise.resolve(opts.params) } : undefined,
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      meta?: { total: number };
      error?: { code: string };
    },
  };
}

async function addOverdueTasks(n: number) {
  const dueDate = toDbDate(addDays(todayIst(), -2));
  for (let i = 0; i < n; i++) {
    await prisma.task.create({ data: { userId, title: `Overdue ${i}`, priority: "P1", dueDate } });
  }
}

/** 10:00 AM IST today, so evening-only detectors stay quiet whenever the suite runs. */
const morning = () => new Date(`${todayIst()}T04:30:00Z`);

const openNudges = () =>
  prisma.nudge.findMany({ where: { userId, dismissedAt: null, actedAt: null } });

beforeEach(async () => {
  await prisma.user.deleteMany();
  const user = await prisma.user.create({
    data: { email: "nudge@example.test", passwordHash: "x" },
  });
  userId = user.id;
  token = (await createSession(userId, "vitest")).token;
  // A review finalised today keeps the weekly-review nudge (FR-REV-01, due on Sundays
  // before the first review) out of these counts on whichever day the suite runs.
  await prisma.review.create({
    data: {
      userId,
      weekStart: toDbDate(weekStart(todayIst())),
      status: "FINAL",
      finalisedAt: new Date(),
    },
  });
});

afterEach(() => setFakeResponder(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("runNudgeDetectors", () => {
  it("stores drafts and a repeat run creates no duplicates", async () => {
    await addOverdueTasks(3);
    const first = await runNudgeDetectors(userId, { now: morning() });
    expect(first).toMatchObject({ created: 2, updated: 0, failed: [] });
    const second = await runNudgeDetectors(userId, { now: morning() });
    expect(second).toMatchObject({ created: 0, updated: 2 });
    const rows = await prisma.nudge.findMany({ where: { userId } });
    expect(rows.map((r) => r.kind).sort()).toEqual(["empty_plan", "overdue_tasks"]);
  });

  it("parallel runs still keep one nudge per dedupe key", async () => {
    await addOverdueTasks(3);
    await Promise.all([
      runNudgeDetectors(userId, { now: morning() }),
      runNudgeDetectors(userId, { now: morning() }),
    ]);
    expect(await prisma.nudge.count({ where: { userId } })).toBe(2);
  });

  it("refreshes the open nudge when the condition changes", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    await addOverdueTasks(2);
    await runNudgeDetectors(userId, { now: morning() });
    const overdue = await prisma.nudge.findMany({ where: { userId, kind: "overdue_tasks" } });
    expect(overdue).toHaveLength(1);
    expect(overdue[0]).toMatchObject({ severity: "ALERT" });
    expect(overdue[0].body).toContain("5 P1/P2 tasks");
  });

  it("never recreates a dismissed or acted-on key", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const [a, b] = await openNudges();
    await prisma.nudge.update({ where: { id: a.id }, data: { dismissedAt: new Date() } });
    await prisma.nudge.update({ where: { id: b.id }, data: { actedAt: new Date() } });
    const again = await runNudgeDetectors(userId, { now: morning() });
    expect(again.created).toBe(0);
    expect(await prisma.nudge.count({ where: { userId } })).toBe(2);
  });

  it("expires an open nudge once its condition is gone, and reopens it if it returns", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    await prisma.task.updateMany({ where: { userId }, data: { completedAt: new Date() } });
    const run = await runNudgeDetectors(userId, { now: morning() });
    expect(run.resolved).toBe(1);
    // Judged at the same clock as the run: `morning()` can be later than now (00:00–10:00 IST).
    const open = await prisma.nudge.findMany({
      where: { userId, dismissedAt: null, actedAt: null, expiresAt: { gt: morning() } },
    });
    expect(open.map((n) => n.kind)).toEqual(["empty_plan"]);

    await prisma.task.updateMany({ where: { userId }, data: { completedAt: null } });
    expect(await runNudgeDetectors(userId, { now: morning() })).toMatchObject({
      created: 0,
      updated: 2,
    });
    expect(await prisma.nudge.count({ where: { userId } })).toBe(2);
  });

  it("a failing detector is reported, the others still run, and its open nudges are kept", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const broken: Detector = {
      kind: "overdue_tasks",
      run: () => Promise.reject(new Error("boom")),
    };
    const result = await runNudgeDetectors(userId, { detectors: [broken] });
    expect(result).toMatchObject({ failed: ["overdue_tasks"], resolved: 0 });
    expect(
      (await openNudges()).some((n) => n.kind === "overdue_tasks" && n.expiresAt! > new Date()),
    ).toBe(true);
  });
});

describe("AI rewording (10.8)", () => {
  /** Rewords every nudge it's given; `body` may be a function of the rule body. */
  const reword = (body: (n: { id: string; title: string }) => string) => {
    let calls = 0;
    setFakeResponder((req) => {
      calls += 1;
      const data = /<data name="nudges">\n([\s\S]*?)\n<\/data>/.exec(
        req.messages.at(-1)!.content,
      )![1]!;
      const nudges = JSON.parse(data) as Array<{ id: string; title: string }>;
      return fakeResult(
        JSON.stringify({ items: nudges.map((n) => ({ id: n.id, body: body(n) })) }),
      );
    });
    return () => calls;
  };

  it("rewords new nudge bodies, keeps the neutral titles, and doesn't redo them hourly", async () => {
    const calls = reword(() => "A few high-priority tasks are waiting; finish one before lunch.");
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const overdue = await prisma.nudge.findFirstOrThrow({
      where: { userId, kind: "overdue_tasks" },
    });
    expect(overdue).toMatchObject({
      source: "AI",
      body: "A few high-priority tasks are waiting; finish one before lunch.",
    });
    expect(overdue.title).not.toContain("finish");
    expect(calls()).toBe(1);

    await addOverdueTasks(1);
    await runNudgeDetectors(userId, { now: morning() });
    expect(calls()).toBe(1);
    expect(await prisma.nudge.findFirstOrThrow({ where: { id: overdue.id } })).toMatchObject({
      source: "AI",
    });
  });

  it("keeps the rule body when the AI's wording has amounts or values", async () => {
    reword(() => "You have 3 overdue tasks worth ₹500.");
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const overdue = await prisma.nudge.findFirstOrThrow({
      where: { userId, kind: "overdue_tasks" },
    });
    expect(overdue.source).toBe("SYSTEM");
    expect(overdue.body).toContain("3 P1/P2 tasks");
  });
});
describe("nudge endpoints", () => {
  it("lists open nudges, most severe first, with a total", async () => {
    await addOverdueTasks(5);
    await runNudgeDetectors(userId, { now: morning() });
    const res = await call<{ kind: string; severity: string }[]>(nudgesGet, "/api/nudges?limit=1", {
      method: "GET",
    });
    expect(res.status).toBe(200);
    expect(res.json.data).toEqual([
      expect.objectContaining({ kind: "overdue_tasks", severity: "ALERT" }),
    ]);
    expect(res.json.meta?.total).toBe(2);
  });

  it("dismiss and act close a nudge and are repeat-safe", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const [a, b] = await openNudges();
    const dismissed = await call<{ dismissedAt: string | null }>(
      dismissRoute,
      `/api/nudges/${a.id}/dismiss`,
      {
        params: { id: a.id },
      },
    );
    expect(dismissed.status).toBe(200);
    expect(dismissed.json.data.dismissedAt).not.toBeNull();
    const again = await call<{ dismissedAt: string }>(dismissRoute, `/api/nudges/${a.id}/dismiss`, {
      params: { id: a.id },
    });
    expect(again.json.data.dismissedAt).toBe(dismissed.json.data.dismissedAt);

    const acted = await call<{ actedAt: string | null }>(actRoute, `/api/nudges/${b.id}/act`, {
      params: { id: b.id },
    });
    expect(acted.json.data.actedAt).not.toBeNull();
    const list = await call<unknown[]>(nudgesGet, "/api/nudges", { method: "GET" });
    expect(list.json.data).toEqual([]);
  });

  it("another user's nudge is 404 and an anonymous call is 401", async () => {
    await addOverdueTasks(3);
    await runNudgeDetectors(userId, { now: morning() });
    const [mine] = await openNudges();
    const other = await prisma.user.create({
      data: { email: "other@example.test", passwordHash: "x" },
    });
    const otherToken = (await createSession(other.id, "vitest")).token;
    const res = await call(dismissRoute, `/api/nudges/${mine.id}/dismiss`, {
      params: { id: mine.id },
      cookie: otherToken,
    });
    expect(res.status).toBe(404);
    expect(
      (await prisma.nudge.findUniqueOrThrow({ where: { id: mine.id } })).dismissedAt,
    ).toBeNull();
    const anon = await call(nudgesGet, "/api/nudges", { method: "GET", cookie: "" });
    expect(anon.status).toBe(401);
  });
});

describe("nudges table rules", () => {
  it("rejects links that leave the app", async () => {
    const base = { userId, kind: "x", title: "t", body: "b" };
    await expect(
      prisma.nudge.create({ data: { ...base, dedupeKey: "x:1", linkUrl: "https://evil.test" } }),
    ).rejects.toThrow();
    await expect(
      prisma.nudge.create({ data: { ...base, dedupeKey: "x:2", linkUrl: "//evil.test" } }),
    ).rejects.toThrow();
    await expect(
      prisma.nudge.create({ data: { ...base, dedupeKey: "x:3", linkUrl: "/goals" } }),
    ).resolves.toBeTruthy();
  });

  it("allows only one open nudge per dedupe key", async () => {
    const base = { userId, kind: "x", title: "t", body: "b", dedupeKey: "x:1" };
    await prisma.nudge.create({ data: base });
    await expect(prisma.nudge.create({ data: base })).rejects.toThrow();
    await prisma.nudge.updateMany({ where: { userId }, data: { dismissedAt: new Date() } });
    await expect(prisma.nudge.create({ data: base })).resolves.toBeTruthy();
  });
});
