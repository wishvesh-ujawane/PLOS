import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as habitDelete } from "@/app/api/habits/[id]/route";
import {
  DELETE as goalDelete,
  GET as goalGet,
  PATCH as goalPatch,
} from "@/app/api/goals/[id]/route";
import { POST as criterionPost } from "@/app/api/goals/[id]/criteria/route";
import { GET as goalsGet, POST as goalsPost } from "@/app/api/goals/route";
import {
  DELETE as criterionDelete,
  PATCH as criterionPatch,
} from "@/app/api/goal-criteria/[id]/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { runNudgeDetectors } from "@/server/nudges/service";

/** IMPLEMENTATION-PLAN 6.6: goals with manual and habit-streak measures (API §7.6). */
const ORIGIN = "http://localhost:3000";
type Handler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> },
) => Promise<NextResponse>;

let userId = "";
let token = "";
let otherToken = "";
const today = todayIst();

async function call<T = unknown>(
  handler: Handler,
  path: string,
  opts: { method?: string; body?: unknown; params?: Record<string, string>; as?: "other" } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${path}`, {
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
    json: (await res.json()) as {
      data: T;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Goal {
  id: string;
  title: string;
  measure: string;
  progress: number;
  status: string | null;
  startValue: number | null;
  currentValue: number | null;
  targetValue: number | null;
  habitId: string | null;
  completedAt: string | null;
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Goal>(goalsPost, "/api/goals", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "goal@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "goal2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("goals", () => {
  it("manual goals take progress from values or by hand, with a status", async () => {
    const books = await add({
      title: "Read 12 books",
      targetValue: 12,
      currentValue: 3,
      unit: "books",
    });
    expect(books).toMatchObject({ measure: "MANUAL", progress: 25, status: null });

    const dated = await add({ title: "Run a 10k", progress: 0, targetDate: addDays(today, 30) });
    expect(dated.status).toBe("ON_TRACK");
    await prisma.goal.update({
      where: { id: dated.id },
      data: { createdAt: new Date(Date.now() - 60 * 86_400_000) },
    });
    const later = await call<Goal>(goalGet, "/x", { params: { id: dated.id } });
    expect(later.json.data.status).toBe("OFF_TRACK");
  });

  it("a manual goal with a starting value counts down to a lower target", async () => {
    const goal = await add({
      title: "Get to 70 kg",
      startValue: 80,
      targetValue: 70,
      currentValue: 75,
      unit: "kg",
    });
    expect(goal).toMatchObject({ startValue: 80, progress: 50 });

    const done = await call<Goal>(goalPatch, "/x", {
      method: "PATCH",
      body: { currentValue: 70 },
      params: { id: goal.id },
    });
    expect(done.json.data).toMatchObject({ startValue: 80, progress: 100 });
  });

  it("habit-streak goals follow the habit's streak", async () => {
    const habit = await prisma.habit.create({ data: { userId, title: "Meditate" } });
    for (const d of [-2, -1, 0]) {
      await prisma.habitLog.create({
        data: { userId, habitId: habit.id, date: toDbDate(addDays(today, d)) },
      });
    }
    const goal = await add({
      title: "30-day streak",
      measure: "HABIT_STREAK",
      habitId: habit.id,
      targetValue: 30,
    });
    expect(goal).toMatchObject({ progress: 10, currentValue: 3, habitId: habit.id });

    const missing = await call(goalsPost, "/api/goals", {
      method: "POST",
      body: { title: "x", measure: "HABIT_STREAK" },
    });
    expect(missing.status).toBe(422);
    expect(missing.json.error?.fields?.habitId).toBeDefined();
  });

  it("deleting the habit turns its goals manual instead of failing", async () => {
    const habit = await prisma.habit.create({ data: { userId, title: "Walk" } });
    for (const d of [-2, -1, 0]) {
      await prisma.habitLog.create({
        data: { userId, habitId: habit.id, date: toDbDate(addDays(today, d)) },
      });
    }
    const goal = await add({
      title: "Walk streak",
      measure: "HABIT_STREAK",
      habitId: habit.id,
      targetValue: 10,
    });
    const res = await call(habitDelete, "/x", { method: "DELETE", params: { id: habit.id } });
    expect(res.status).toBe(200);
    expect(await prisma.goal.findUniqueOrThrow({ where: { id: goal.id } })).toMatchObject({
      measure: "MANUAL",
      habitId: null,
      // 3 of 10 days, not the 0 stored when the goal was set.
      progress: 30,
    });
  });

  it("the quiet-goal nudge shows the calculated progress", async () => {
    const habit = await prisma.habit.create({ data: { userId, title: "Stretch" } });
    await prisma.habitLog.create({
      data: { userId, habitId: habit.id, date: toDbDate(today) },
    });
    await add({
      title: "Stretch streak",
      measure: "HABIT_STREAK",
      habitId: habit.id,
      targetValue: 4,
    });
    await prisma.$executeRaw`UPDATE goals SET updated_at = now() - interval '10 days' WHERE user_id = ${userId}`;
    await runNudgeDetectors(userId);
    const nudge = await prisma.nudge.findFirstOrThrow({ where: { userId, kind: "stale_goal" } });
    expect(nudge.body).toContain("It's at 25%");
  });

  it("measures that arrive later are refused for now", async () => {
    const res = await call(goalsPost, "/api/goals", {
      method: "POST",
      body: { title: "Emergency fund", measure: "PLANNER_GOAL" },
    });
    expect(res.status).toBe(422);
  });

  it("completes, archives and deletes; another user's goal is 404", async () => {
    const g = await add({ title: "Learn Spanish" });
    const done = await call<Goal>(goalPatch, "/x", {
      method: "PATCH",
      body: { completed: true },
      params: { id: g.id },
    });
    expect(done.json.data).toMatchObject({ progress: 100, status: null });
    expect(done.json.data.completedAt).not.toBeNull();
    await call(goalPatch, "/x", {
      method: "PATCH",
      body: { archived: true },
      params: { id: g.id },
    });
    expect((await call<Goal[]>(goalsGet, "/api/goals")).json.data).toEqual([]);
    expect(
      (await call<Goal[]>(goalsGet, "/api/goals?includeArchived=true")).json.data,
    ).toHaveLength(1);

    const params = { id: g.id };
    expect((await call(goalGet, "/x", { params, as: "other" })).status).toBe(404);
    expect(
      (await call(goalPatch, "/x", { method: "PATCH", body: { title: "x" }, params, as: "other" }))
        .status,
    ).toBe(404);
    expect((await call(goalDelete, "/x", { method: "DELETE", params, as: "other" })).status).toBe(
      404,
    );
    expect((await call(goalDelete, "/x", { method: "DELETE", params })).status).toBe(200);
  });

  it("the database keeps the measure and its reference consistent", async () => {
    await expect(
      prisma.goal.create({ data: { userId, title: "x", measure: "HABIT_STREAK" } }),
    ).rejects.toThrow();
    await expect(
      prisma.goal.create({ data: { userId, title: "x", measure: "MANUAL", plannerGoalKey: "g1" } }),
    ).rejects.toThrow();
    await expect(
      prisma.goal.create({ data: { userId, title: "x", progress: 101 } }),
    ).rejects.toThrow();
  });

  it("criteria (F7): created with the goal, ticked, added, removed; all met nudges once", async () => {
    type Criterion = { id: string; text: string; metAt: string | null };
    const g = (await add({ title: "Run a 10k", criteria: ["Run 5k", "Run 8k"] })) as Goal & {
      criteria: Criterion[];
    };
    expect(g.criteria.map((c) => [c.text, c.metAt])).toEqual([
      ["Run 5k", null],
      ["Run 8k", null],
    ]);

    const added = await call<Criterion>(criterionPost, "/x", {
      method: "POST",
      body: { text: "  Run 10k  " },
      params: { id: g.id },
    });
    expect(added.status).toBe(201);
    expect(added.json.data.text).toBe("Run 10k");
    expect(
      (
        await call(criterionPost, "/x", {
          method: "POST",
          body: { text: "" },
          params: { id: g.id },
        })
      ).status,
    ).toBe(422);

    for (const c of [...g.criteria, added.json.data]) {
      const res = await call<Criterion>(criterionPatch, "/x", {
        method: "PATCH",
        body: { met: true },
        params: { id: c.id },
      });
      expect(res.json.data.metAt).not.toBeNull();
    }
    const after = await call<Goal & { criteria: Criterion[] }>(goalGet, "/x", {
      params: { id: g.id },
    });
    expect(after.json.data.criteria.every((c) => c.metAt !== null)).toBe(true);

    await runNudgeDetectors(userId);
    const nudge = await prisma.nudge.findFirst({ where: { userId, kind: "goal_criteria_met" } });
    expect(nudge).toMatchObject({ entityId: g.id, linkUrl: "/goals" });

    // Another owner can't see, tick or delete them.
    const id = added.json.data.id;
    expect(
      (
        await call(criterionPatch, "/x", {
          method: "PATCH",
          body: { met: false },
          params: { id },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(criterionPost, "/x", {
          method: "POST",
          body: { text: "x" },
          params: { id: g.id },
          as: "other",
        })
      ).status,
    ).toBe(404);
    expect(
      (await call(criterionDelete, "/x", { method: "DELETE", params: { id }, as: "other" })).status,
    ).toBe(404);
    expect((await call(criterionDelete, "/x", { method: "DELETE", params: { id } })).status).toBe(
      200,
    );
    expect(await prisma.goalCriterion.count({ where: { goalId: g.id } })).toBe(2);
  });

  it("criteria are capped at 20 per goal and need 1-200 characters in the database", async () => {
    const g = await add({ title: "Many", criteria: Array.from({ length: 20 }, (_, i) => `C${i}`) });
    const res = await call(criterionPost, "/x", {
      method: "POST",
      body: { text: "One more" },
      params: { id: g.id },
    });
    expect(res.status).toBe(422);
    expect(res.json.error?.fields?.text).toMatch(/at most 20/);
    await expect(
      prisma.goalCriterion.create({ data: { userId, goalId: g.id, text: "" } }),
    ).rejects.toThrow();
  });
});
