import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as checkupDonePost } from "@/app/api/checkups/[id]/done/route";
import { PATCH as checkupPatch } from "@/app/api/checkups/[id]/route";
import { GET as checkupsGet, POST as checkupsPost } from "@/app/api/checkups/route";
import { GET as checkInGet, PUT as checkInPut } from "@/app/api/health/check-in/[date]/route";
import { GET as trendsGet } from "@/app/api/health/trends/route";
import { PUT as dosePut } from "@/app/api/medications/[id]/doses/route";
import { GET as dosesGet } from "@/app/api/medications/doses/route";
import { PATCH as medPatch } from "@/app/api/medications/[id]/route";
import { POST as medsPost } from "@/app/api/medications/route";
import { POST as reviewsPost } from "@/app/api/reviews/route";
import { addDays, istDayRange, todayIst, toDbDate, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import { dosesOn, markMissedDoses, updateMedication } from "@/server/health/medicines";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureStarterRoutine } from "@/server/planning/service";

/** 11.4 Health core (PRD §7.11, API §7.13, DATABASE §8.5–8.8). */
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
  opts: {
    method?: string;
    body?: unknown;
    params?: Record<string, string>;
    as?: "other";
    path?: string;
  } = {},
) {
  const res = await handler(
    new NextRequest(`${ORIGIN}${opts.path ?? "/api/health"}`, {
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

interface CheckIn {
  sleepHours: number | null;
  steps: number | null;
  workoutMin: number | null;
  workoutType: string | null;
  mood: number | null;
  energy: number | null;
  logged: boolean;
}

const putCheckIn = (date: string, body: Record<string, unknown>) =>
  call<CheckIn>(checkInPut, { method: "PUT", params: { date }, body });

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "health@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  await ensureStarterRoutine(userId);
  const other = await prisma.user.create({
    data: { email: "health2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("evening check-in (FR-HLT-01)", () => {
  it("saves health values and mood/energy together; null clears, left-out stays", async () => {
    const saved = await putCheckIn(today, {
      sleepHours: 7.5,
      steps: 8000,
      workoutMin: 30,
      workoutType: "Run",
      mood: 4,
      energy: 3,
    });
    expect(saved.json.data).toMatchObject({
      sleepHours: 7.5,
      steps: 8000,
      workoutMin: 30,
      workoutType: "Run",
      mood: 4,
      energy: 3,
      logged: true,
    });
    const entry = await prisma.dailyEntry.findUniqueOrThrow({
      where: { userId_date: { userId, date: toDbDate(today) } },
    });
    expect(entry).toMatchObject({ mood: 4, energy: 3 });

    const again = await putCheckIn(today, { steps: 9000, sleepHours: null });
    expect(again.json.data).toMatchObject({
      steps: 9000,
      sleepHours: null,
      workoutMin: 30,
      mood: 4,
    });
    expect(await prisma.healthLog.count({ where: { userId } })).toBe(2);

    // Someone else's check-in for the same day is separate.
    const theirs = await call<CheckIn>(checkInGet, { params: { date: today }, as: "other" });
    expect(theirs.json.data.logged).toBe(false);
  });

  it("doesn't count last night's sleep as the day's check-in", async () => {
    const morning = await putCheckIn(today, { sleepHours: 7 });
    expect(morning.json.data).toMatchObject({ sleepHours: 7, logged: false });
    const evening = await putCheckIn(today, { steps: 5000 });
    expect(evening.json.data).toMatchObject({ sleepHours: 7, steps: 5000, logged: true });
  });

  it("rejects future days and implausible values, writing nothing", async () => {
    const future = await putCheckIn(addDays(today, 1), { steps: 100 });
    expect(future.json.error?.code).toBe("VALIDATION_FAILED");
    const tooMuch = await putCheckIn(today, { sleepHours: 25, steps: 100 });
    expect(tooMuch.json.error?.fields?.sleepHours).toBeDefined();
    const light = await putCheckIn(today, { weightKg: 5 });
    expect(light.json.error?.code).toBe("VALIDATION_FAILED");
    expect(await prisma.healthLog.count({ where: { userId } })).toBe(0);
  });

  it("shows 7-day trends with the average and the workout streak (FR-HLT-02)", async () => {
    for (const [d, sleep, workout] of [
      [-2, 6, 20],
      [-1, 8, 0],
      [0, 7, 45],
    ] as const) {
      await putCheckIn(addDays(today, d), { sleepHours: sleep, workoutMin: workout });
    }
    const sleep = await call<{ points: unknown[]; average: number }>(trendsGet, {
      path: "/api/health/trends?metric=SLEEP_HOURS&days=7",
    });
    expect(sleep.json.data).toMatchObject({ average: 7 });
    expect(sleep.json.data.points).toHaveLength(3);
    const workout = await call<{ streak: number }>(trendsGet, {
      path: "/api/health/trends?metric=WORKOUT_MIN&days=7",
    });
    expect(workout.json.data.streak).toBe(1);
  });

  it("adds health numbers to the weekly review (FR-REV-02)", async () => {
    const lastWeek = addDays(weekStart(today), -7);
    await putCheckIn(addDays(lastWeek, 1), { sleepHours: 6, workoutMin: 30 });
    await putCheckIn(addDays(lastWeek, 2), { sleepHours: 8 });
    const review = await call<{
      weekStats: {
        pillars: Array<{ pillarKey: string; metrics: Array<{ key: string; value: string }> }>;
      };
    }>(reviewsPost, { method: "POST", body: { weekStart: lastWeek }, path: "/api/reviews" });
    const health = review.json.data.weekStats.pillars.find((p) => p.pillarKey === "HEALTH")!;
    expect(Object.fromEntries(health.metrics.map((m) => [m.key, m.value]))).toMatchObject({
      check_in_days: "2",
      workout_days: "1",
      sleep_average: "7",
    });
  });
});

describe("medicines and doses (FR-HLT-03)", () => {
  /** Added two days ago, unless `scheduleFrom` says otherwise. */
  async function addMedicine(
    body: Record<string, unknown> = {},
    scheduleFrom = istDayRange(addDays(today, -2)).start,
  ) {
    const res = await call<{ id: string }>(medsPost, {
      method: "POST",
      path: "/api/medications",
      body: {
        name: "Vitamin D",
        dose: "1 tablet",
        timesMin: [480, 1260],
        startDate: today,
        ...body,
      },
    });
    expect(res.status).toBe(201);
    await prisma.medication.update({ where: { id: res.json.data.id }, data: { scheduleFrom } });
    return res.json.data.id;
  }

  it("lists today's doses, records one and refuses a time that isn't scheduled", async () => {
    const id = await addMedicine();
    const doses = await call<Array<{ scheduledFor: string; status: string | null }>>(dosesGet, {
      path: `/api/medications/doses?date=${today}`,
    });
    expect(doses.json.data).toHaveLength(2);
    const first = doses.json.data[0]!;
    const taken = await call<{ status: string }>(dosePut, {
      method: "PUT",
      params: { id },
      body: { scheduledFor: first.scheduledFor, status: "TAKEN" },
    });
    expect(taken.json.data.status).toBe("TAKEN");

    const wrong = await call(dosePut, {
      method: "PUT",
      params: { id },
      body: {
        scheduledFor: new Date(istDayRange(today).start.getTime() + 600 * 60_000).toISOString(),
        status: "TAKEN",
      },
    });
    expect(wrong.json.error?.code).toBe("VALIDATION_FAILED");
    const foreign = await call(dosePut, {
      method: "PUT",
      params: { id },
      body: { scheduledFor: first.scheduledFor, status: "SKIPPED" },
      as: "other",
    });
    expect(foreign.status).toBe(404);

    const bad = await call(medsPost, {
      method: "POST",
      path: "/api/medications",
      body: { name: "X", dose: "1", timesMin: [], startDate: today },
    });
    expect(bad.json.error?.code).toBe("VALIDATION_FAILED");
  });

  it("marks doses MISSED 2 hours after their time, once", async () => {
    await addMedicine({ startDate: addDays(today, -1), timesMin: [480] });
    // 11:00 AM IST today: yesterday's and today's 8:00 AM doses are both over 2 hours old.
    const now = new Date(istDayRange(today).start.getTime() + 660 * 60_000);
    expect(await markMissedDoses(userId, now)).toBe(2);
    expect(await markMissedDoses(userId, now)).toBe(0);
    // 9:30 AM: today's dose isn't 2 hours old yet.
    await prisma.medicationDose.deleteMany({ where: { userId } });
    const early = new Date(istDayRange(today).start.getTime() + 570 * 60_000);
    expect(await markMissedDoses(userId, early)).toBe(1);
  });

  it("never expects or misses doses from before the medicine was added or changed (D-31)", async () => {
    const at = (minutes: number) => new Date(istDayRange(today).start.getTime() + minutes * 60_000);
    // Added at 10 AM with an 8 AM and a 9 PM dose: today's 8 AM was never expected.
    const id = await addMedicine({ startDate: addDays(today, -1) }, at(600));
    expect(await dosesOn(userId, addDays(today, -1))).toEqual([]);
    expect((await dosesOn(userId, today)).map((d) => d.timeMin)).toEqual([1260]);
    expect(await markMissedDoses(userId, at(660))).toBe(0);

    // Saving the form without a change keeps the schedule; new times start one.
    const same = { name: "Vitamin D3", timesMin: [1260, 480], startDate: addDays(today, -1) };
    await updateMedication(userId, id, same, at(700));
    const from = async () =>
      (await prisma.medication.findUniqueOrThrow({ where: { id } })).scheduleFrom;
    expect(await from()).toEqual(at(600));
    await updateMedication(userId, id, { timesMin: [660, 1260] }, at(800));
    expect(await from()).toEqual(at(800));
    expect(await markMissedDoses(userId, at(900))).toBe(0);

    // Stopped, then taken up again.
    await call(medPatch, { method: "PATCH", params: { id }, body: { active: false } });
    expect(await from()).toEqual(at(800));
    await updateMedication(userId, id, { active: true }, at(1300));
    expect(await from()).toEqual(at(1300));
    expect(await dosesOn(userId, today)).toEqual([]);
  });
});

describe("checkups (FR-HLT-04)", () => {
  it("works out the next due date and moves it on when done", async () => {
    const created = await call<{ id: string; nextDueOn: string }>(checkupsPost, {
      method: "POST",
      path: "/api/checkups",
      body: { type: "Blood work", intervalMonths: 12, lastDoneOn: "2026-01-15" },
    });
    expect(created.json.data.nextDueOn).toBe("2027-01-15");
    const id = created.json.data.id;

    const done = await call<{ lastDoneOn: string; nextDueOn: string }>(checkupDonePost, {
      method: "POST",
      params: { id },
      body: { doneOn: today },
    });
    expect(done.json.data).toMatchObject({ lastDoneOn: today });
    expect(done.json.data.nextDueOn > today).toBe(true);

    const edited = await call<{ nextDueOn: string }>(checkupPatch, {
      method: "PATCH",
      params: { id },
      body: { nextDueOn: "2030-01-01" },
    });
    expect(edited.json.data.nextDueOn).toBe("2030-01-01");
    const list = await call<Array<{ type: string }>>(checkupsGet, { path: "/api/checkups" });
    expect(list.json.data.map((c) => c.type)).toEqual(["Blood work"]);
    const foreign = await call(checkupDonePost, {
      method: "POST",
      params: { id },
      body: { doneOn: today },
      as: "other",
    });
    expect(foreign.status).toBe(404);
  });
});
