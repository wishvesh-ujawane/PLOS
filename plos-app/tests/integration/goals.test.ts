import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as habitDelete } from "@/app/api/habits/[id]/route";
import {
  DELETE as goalDelete,
  GET as goalGet,
  PATCH as goalPatch,
} from "@/app/api/goals/[id]/route";
import { GET as goalsGet, POST as goalsPost } from "@/app/api/goals/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";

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
    });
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
});
