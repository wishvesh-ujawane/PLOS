import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as boardGet } from "@/app/api/board/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { getBoard } from "@/server/board/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** IMPLEMENTATION-PLAN 8.3: the Board in one request (API §7.3). */
const ORIGIN = "http://localhost:3000";
let userId = "";
let token = "";
let otherToken = "";
const today = todayIst();

const get = async (query = "", as?: "other") => {
  const res = await (boardGet as (req: NextRequest) => Promise<NextResponse>)(
    new NextRequest(`${ORIGIN}/api/board${query}`, {
      headers: { origin: ORIGIN, cookie: `plos_session=${as ? otherToken : token}` },
    }),
  );
  return {
    status: res.status,
    json: (await res.json()) as { data: Awaited<ReturnType<typeof getBoard>> },
  };
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "board@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "board2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/board", () => {
  it("returns every section in one response; AI wording arrives after it", async () => {
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.task.create({
      data: {
        userId,
        title: "Book a checkup",
        priority: "P1",
        dueDate: toDbDate(today),
        pillarId: health.id,
      },
    });
    await prisma.nudge.create({
      data: {
        userId,
        kind: "broken_streak",
        pillarId: health.id,
        severity: "WARN",
        title: "A streak is at risk",
        body: "Do it before bed.",
        dedupeKey: "broken_streak:x",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await prisma.keyDate.create({
      data: {
        userId,
        title: "Anniversary",
        date: toDbDate(addDays(today, 3)),
        repeatsYearly: false,
      },
    });
    await prisma.focus.create({
      data: {
        userId,
        text: "Ship v2",
        startDate: toDbDate(today),
        endDate: toDbDate(addDays(today, 89)),
      },
    });

    const res = await get();
    expect(res.status).toBe(200);
    const b = res.json.data;
    expect(b).toMatchObject({
      date: today,
      aiStatus: "OK",
      dayStarted: false,
      alertCount: 1,
      oneThingSuggestion: "Book a checkup",
      focus: { text: "Ship v2" },
      approvals: { count: 0, top: [] },
    });
    // The Board never waits for the AI: this response has the rule wording,
    // and the (fake) AI wording is stored after it (ARCHITECTURE §9.7).
    expect(b.doNow[0]).toMatchObject({ title: "Book a checkup", reasonSource: "RULE" });
    expect((await get()).json.data.doNow[0]).toMatchObject({
      reasonSource: "AI",
      reason: "Worth doing now while it's fresh.",
    });
    expect(b.pillars).toHaveLength(8);
    expect(b.pillars.find((p) => p.key === "HEALTH")!.headlineSignal).toBe("A streak is at risk");
    expect(b.keyDates.map((k) => k.keyDate.title)).toEqual(["Anniversary"]);
    expect(b.dayBlocks.length).toBeGreaterThan(0);
    expect(b.dayBlocks.map((x) => x.startMin)).toEqual(
      [...b.dayBlocks.map((x) => x.startMin)].sort((x, y) => x - y),
    );

    // Once the One Thing is set, no suggestion is offered.
    await prisma.dailyEntry.update({
      where: { userId_date: { userId, date: toDbDate(today) } },
      data: { oneThing: "Rest", dayStartedAt: new Date() },
    });
    const after = (await get()).json.data;
    expect(after).toMatchObject({ oneThingSuggestion: null, dayStarted: true });
    expect(after.dailyEntry?.oneThing).toBe("Rest");
  });

  it("counts today's progress for the caller only (FR-BRD-10)", async () => {
    const yesterday = addDays(today, -1);
    await prisma.task.createMany({
      data: [
        {
          userId,
          title: "Done today",
          priority: "P2",
          dueDate: toDbDate(yesterday),
          completedAt: new Date(),
        },
        { userId, title: "Due today", priority: "P2", dueDate: toDbDate(today) },
        { userId, title: "Planned today", priority: "P2", plannedFor: toDbDate(today) },
        { userId, title: "Late", priority: "P2", dueDate: toDbDate(yesterday) },
      ],
    });
    const created = new Date(Date.now() - 10 * 86_400_000);
    const walk = await prisma.habit.create({ data: { userId, title: "Walk", createdAt: created } });
    await prisma.habit.create({ data: { userId, title: "Read", createdAt: created } });
    await prisma.habitLog.createMany({
      data: [
        { userId, habitId: walk.id, date: toDbDate(today) },
        { userId, habitId: walk.id, date: toDbDate(yesterday) },
      ],
    });

    const { progress, dayBlocks } = (await get()).json.data;
    expect(progress).toMatchObject({
      tasks: { done: 1, total: 3 },
      overdue: 1,
      habits: { done: 1, due: 2, longestStreak: 2 },
    });
    expect(progress.habitWeek).toHaveLength(7);
    expect(progress.habitWeek.at(-1)).toEqual({ date: today, done: 1, due: 2 });
    expect(progress.habitWeek.at(-2)).toEqual({ date: yesterday, done: 1, due: 2 });
    const planned = dayBlocks.filter((x) => x.kind !== "SLEEP");
    expect(progress.blocks).toEqual({ done: 0, total: planned.length });

    const theirs = (await get("", "other")).json.data.progress;
    expect(theirs).toMatchObject({ tasks: { done: 0, total: 0 }, overdue: 0 });
    expect(theirs.habits).toEqual({ done: 0, due: 0, longestStreak: 0 });
  });

  it("shows only the caller's data and validates the date", async () => {
    await prisma.task.create({
      data: { userId, title: "Mine", priority: "P1", dueDate: toDbDate(today) },
    });
    const theirs = (await get("", "other")).json.data;
    expect([...theirs.doNow, ...theirs.today].map((i) => i.title)).not.toContain("Mine");
    expect((await get("?date=12-08-2026")).status).toBe(422);
    expect((await get(`?date=${addDays(today, 1)}`)).json.data.date).toBe(addDays(today, 1));
  });
});
