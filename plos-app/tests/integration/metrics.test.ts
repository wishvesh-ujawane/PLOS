import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as metricsGet } from "@/app/api/metrics/route";
import { addDays, istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { getBoard } from "@/server/board/service";
import { approveMemory, rejectMemory } from "@/server/memory/service";
import { getSuccessMetrics } from "@/server/metrics/service";
import { recordBoardView } from "@/server/metrics/tracking";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** IMPLEMENTATION-PLAN 14.8: success-criteria tracking (PRD §16, API §7.2). */
const ORIGIN = "http://localhost:3000";
let userId = "";
let token = "";
const today = todayIst();

const entry = (date: string) =>
  prisma.dailyEntry.findUniqueOrThrow({ where: { userId_date: { userId, date: toDbDate(date) } } });

const pendingMemory = (content: string) =>
  prisma.aiMemory.create({
    data: {
      userId,
      kind: "FACT",
      content,
      sensitivity: "PERSONAL",
      status: "PENDING",
      sourceType: "CHAT_MESSAGE",
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (
    await prisma.user.create({ data: { email: "metrics@example.test", passwordHash: "x" } })
  ).id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("recordBoardView", () => {
  it("keeps the first open time, adds new tasks once and never touches updated_at", async () => {
    const first = new Date("2026-12-11T03:00:00Z");
    await recordBoardView(userId, today, ["t1", "t2"], first);
    const created = await entry(today);
    expect(created.boardOpenedAt).toEqual(first);

    await recordBoardView(userId, today, ["t2", "t3"], new Date("2026-12-11T09:00:00Z"));
    const after = await entry(today);
    expect(after.boardOpenedAt).toEqual(first);
    expect([...after.suggestedTaskIds].sort()).toEqual(["t1", "t2", "t3"]);
    expect(after.updatedAt).toEqual(created.updatedAt);
  });

  it("marks an existing entry opened without changing what the owner wrote", async () => {
    await prisma.dailyEntry.create({
      data: { userId, date: toDbDate(today), oneThing: "Ship 14.8" },
    });
    await recordBoardView(userId, today, []);
    const e = await entry(today);
    expect(e.boardOpenedAt).not.toBeNull();
    expect(e.oneThing).toBe("Ship 14.8");
  });

  it("is recorded by the Board with the tasks it shows", async () => {
    const task = await prisma.task.create({
      data: { userId, title: "Pay the card", priority: "P1", dueDate: toDbDate(today) },
    });
    await getBoard(userId, today);
    const e = await entry(today);
    expect(e.boardOpenedAt).not.toBeNull();
    expect(e.suggestedTaskIds).toContain(task.id);
  });
});

describe("memory decisions", () => {
  it("dates approving or rejecting a proposal, not blocking an active memory", async () => {
    const approved = await pendingMemory("Prefers late-night focus");
    const rejected = await pendingMemory("Dislikes mornings");
    const active = await prisma.aiMemory.create({
      data: {
        userId,
        kind: "FACT",
        content: "Lives in Pune",
        status: "ACTIVE",
        sourceType: "MANUAL",
      },
    });
    await approveMemory(userId, approved.id);
    await rejectMemory(userId, rejected.id);
    await rejectMemory(userId, active.id);
    const rows = await prisma.aiMemory.findMany({
      where: { userId },
      select: { id: true, decidedAt: true },
    });
    const decided = new Map(rows.map((r) => [r.id, r.decidedAt]));
    expect(decided.get(approved.id)).not.toBeNull();
    expect(decided.get(rejected.id)).not.toBeNull();
    expect(decided.get(active.id)).toBeNull();
  });
});

describe("getSuccessMetrics", () => {
  it("measures the 8 weeks from the account's first day", async () => {
    // Account created 9 days ago: week 1 is over, week 2 is in progress.
    const start = addDays(today, -9);
    await prisma.user.update({
      where: { id: userId },
      data: { createdAt: istDayRange(start).start },
    });
    for (let i = 0; i < 7; i += 1) {
      await prisma.dailyEntry.create({
        data: { userId, date: toDbDate(addDays(start, i)), boardOpenedAt: new Date() },
      });
    }
    const done = await prisma.task.create({
      data: { userId, title: "Done", completedAt: new Date() },
    });
    const open = await prisma.task.create({ data: { userId, title: "Open" } });
    await prisma.dailyEntry.update({
      where: { userId_date: { userId, date: toDbDate(addDays(start, 1)) } },
      data: { suggestedTaskIds: [done.id, open.id] },
    });
    // Today's suggestions aren't judged yet.
    await recordBoardView(userId, today, [open.id]);
    const action = (status: "APPLIED" | "UNDONE") =>
      prisma.aiAction.create({
        data: {
          userId,
          type: "task.create",
          tier: 1,
          status,
          payload: {},
          sourceType: "CHAT_MESSAGE",
        },
      });
    await Promise.all([action("APPLIED"), action("APPLIED"), action("APPLIED"), action("UNDONE")]);
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.habit.create({ data: { userId, title: "Walk", pillarId: health.id } });

    const { window, metrics } = await getSuccessMetrics(userId);
    const m = Object.fromEntries(metrics.map((x) => [x.key, x]));
    expect(window).toMatchObject({ start, week: 2, finished: false });
    expect(m.board_days).toMatchObject({ status: "ON_TARGET", value: 1, total: 1 });
    expect(m.board_days!.weeks).toHaveLength(2);
    expect(m.ai_suggestions).toMatchObject({ status: "BELOW", value: 1, total: 2 });
    expect(m.tier1_undone).toMatchObject({ status: "BELOW", value: 1, total: 4 });
    expect(m.pillar_coverage).toMatchObject({ status: "BELOW", value: 1, total: 8 });
    expect(m.pillar_coverage!.missing).toHaveLength(7);
    expect(m.checkins!.status).toBe("BELOW");
    expect(m.board_speed!.status).toBe("OUTSIDE");
  });

  it("is served to the owner only", async () => {
    const get = (cookie?: string) =>
      (metricsGet as (req: NextRequest) => Promise<NextResponse>)(
        new NextRequest(`${ORIGIN}/api/metrics`, {
          headers: { origin: ORIGIN, ...(cookie ? { cookie } : {}) },
        }),
      );
    expect((await get()).status).toBe(401);
    const res = await get(`plos_session=${token}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { metrics: unknown[] } };
    expect(body.data.metrics).toHaveLength(17);
  });
});
