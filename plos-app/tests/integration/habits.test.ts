import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE as logDelete, PUT as logPut } from "@/app/api/habits/[id]/logs/[date]/route";
import { DELETE as habitDelete, PATCH as habitPatch } from "@/app/api/habits/[id]/route";
import { GET as logsGet } from "@/app/api/habits/logs/route";
import { GET as habitsGet, POST as habitsPost } from "@/app/api/habits/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { isoWeekday } from "@/lib/habits";
import { createSession } from "@/server/auth/session";

/** IMPLEMENTATION-PLAN 6.3: habits and habit logs (API §7.6). */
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

interface Habit {
  id: string;
  title: string;
  streak: number;
  doneToday: boolean;
  dueToday: boolean;
  ritualType: string | null;
  workModes: string[];
  archivedAt: string | null;
}

const add = async (body: Record<string, unknown>) => {
  const res = await call<Habit>(habitsPost, "/api/habits", { method: "POST", body });
  expect(res.status).toBe(201);
  return res.json.data;
};
const mark = (id: string, date: string, as?: "other") =>
  call(logPut, "/x", { method: "PUT", body: {}, params: { id, date }, as });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "hab@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  const other = await prisma.user.create({
    data: { email: "hab2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("habits", () => {
  it("creates habits and rituals and validates input", async () => {
    const h = await add({ title: "Meditate", ritualType: "MORNING" });
    expect(h).toMatchObject({
      title: "Meditate",
      ritualType: "MORNING",
      streak: 0,
      doneToday: false,
    });
    const bad = await call(habitsPost, "/api/habits", {
      method: "POST",
      body: { title: "", workModes: ["WFO", "WFO"], isRitual: true },
    });
    expect(bad.status).toBe(422);
  });

  it("marks days done (repeat-safe), counts streaks and lists logs", async () => {
    const h = await add({ title: "Walk" });
    for (const d of [-2, -1, 0]) expect((await mark(h.id, addDays(today, d))).status).toBe(200);
    expect((await mark(h.id, today)).status).toBe(200);
    const [listed] = (await call<Habit[]>(habitsGet, "/api/habits")).json.data;
    expect(listed).toMatchObject({ streak: 3, doneToday: true, dueToday: true });

    const logs = await call<Array<{ date: string }>>(
      logsGet,
      `/api/habits/logs?from=${addDays(today, -6)}&to=${today}`,
    );
    expect(logs.json.data.map((l) => l.date)).toEqual([
      addDays(today, -2),
      addDays(today, -1),
      today,
    ]);

    await call(logDelete, "/x", { method: "DELETE", params: { id: h.id, date: today } });
    const [after] = (await call<Habit[]>(habitsGet, "/api/habits")).json.data;
    expect(after).toMatchObject({ streak: 2, doneToday: false });
  });

  it("refuses future days and ranges over 92 days", async () => {
    const h = await add({ title: "Read" });
    expect((await mark(h.id, addDays(today, 1))).status).toBe(422);
    const wide = await call(logsGet, `/api/habits/logs?from=${addDays(today, -92)}&to=${today}`);
    expect(wide.status).toBe(422);
  });

  it("skips days outside the habit's work modes", async () => {
    // Make yesterday a SUNDAY-mode day so an office-only habit doesn't apply.
    const yesterday = addDays(today, -1);
    const modes: Record<string, string> = {};
    for (let d = 1; d <= 7; d++) modes[String(d)] = "WFO";
    modes[String(isoWeekday(yesterday))] = "SUNDAY";
    await prisma.user.update({ where: { id: userId }, data: { workModeByWeekday: modes } });

    const h = await add({ title: "Commute reading", workModes: ["WFO"] });
    await mark(h.id, addDays(today, -2));
    const [listed] = (await call<Habit[]>(habitsGet, "/api/habits")).json.data;
    expect(listed).toMatchObject({ streak: 1, dueToday: true });
  });

  it("follows the work mode chosen for a single day, not only the weekday's", async () => {
    const modes = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), "WFO"]));
    await prisma.user.update({ where: { id: userId }, data: { workModeByWeekday: modes } });
    const office = await add({ title: "Commute reading", workModes: ["WFO"] });
    const home = await add({ title: "Lunch walk", workModes: ["WFH"] });
    await mark(office.id, addDays(today, -2));
    // Yesterday and today were switched to working from home.
    for (const d of [-1, 0]) {
      await prisma.dailyEntry.create({
        data: { userId, date: toDbDate(addDays(today, d)), workMode: "WFH" },
      });
    }
    const listed = (await call<Habit[]>(habitsGet, "/api/habits")).json.data;
    expect(listed.find((h) => h.id === office.id)).toMatchObject({ streak: 1, dueToday: false });
    expect(listed.find((h) => h.id === home.id)).toMatchObject({ streak: 0, dueToday: true });
  });

  it("archives (keeping history) and deletes", async () => {
    const h = await add({ title: "Stretch" });
    await mark(h.id, today);
    await call(habitPatch, "/x", {
      method: "PATCH",
      body: { archived: true },
      params: { id: h.id },
    });
    expect((await call<Habit[]>(habitsGet, "/api/habits")).json.data).toEqual([]);
    const all = await call<Habit[]>(habitsGet, "/api/habits?includeArchived=true");
    expect(all.json.data[0].archivedAt).not.toBeNull();
    expect(await prisma.habitLog.count({ where: { habitId: h.id } })).toBe(1);
    await call(habitDelete, "/x", { method: "DELETE", params: { id: h.id } });
    expect(await prisma.habitLog.count({ where: { habitId: h.id } })).toBe(0);
  });

  it("another user's habit is 404 for edit, log and delete", async () => {
    const h = await add({ title: "Mine" });
    const params = { id: h.id };
    expect(
      (await call(habitPatch, "/x", { method: "PATCH", body: { title: "x" }, params, as: "other" }))
        .status,
    ).toBe(404);
    expect((await mark(h.id, today, "other")).status).toBe(404);
    expect((await call(habitDelete, "/x", { method: "DELETE", params, as: "other" })).status).toBe(
      404,
    );
    expect(await prisma.habitLog.count()).toBe(0);
  });

  it("the database allows one log per habit per day", async () => {
    const h = await add({ title: "Water" });
    await prisma.habitLog.create({ data: { userId, habitId: h.id, date: toDbDate(today) } });
    await expect(
      prisma.habitLog.create({ data: { userId, habitId: h.id, date: toDbDate(today) } }),
    ).rejects.toThrow();
  });
});
