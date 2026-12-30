import "server-only";
import type { HealthMetric } from "@/generated/prisma/client";
import { addDays, fromDbDate, todayIst, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { CHECK_IN_METRICS, averageOf, workoutStreak, type CheckInField } from "@/lib/health";
import type { CheckInInput } from "@/lib/validations/health";
import { setHealthGoalStart } from "@/server/goals/health-start";

/**
 * Health check-in and trends (PRD FR-HLT-01..02, API §7.13). Values are logged
 * and charted, never interpreted (FR-HLT-07). Medicines and checkups are in
 * ./medicines.ts and ./checkups.ts.
 */
export interface CheckInDto {
  date: string;
  sleepHours: number | null;
  steps: number | null;
  workoutMin: number | null;
  workoutType: string | null;
  weightKg: number | null;
  waterL: number | null;
  mood: number | null;
  energy: number | null;
  /** Whether anything was logged for the day. */
  logged: boolean;
}

export function checkNotFuture(date: string, today = todayIst()) {
  if (date > today) {
    throw new AppError("VALIDATION_FAILED", "You can't log a day that hasn't happened yet.", {
      fields: { date: "You can't log a day that hasn't happened yet." },
    });
  }
}

export async function getCheckIn(userId: string, date: string): Promise<CheckInDto> {
  const [logs, entry] = await Promise.all([
    prisma.healthLog.findMany({ where: { userId, date: toDbDate(date), source: "MANUAL" } }),
    prisma.dailyEntry.findUnique({
      where: { userId_date: { userId, date: toDbDate(date) } },
      select: { mood: true, energy: true },
    }),
  ]);
  const value = (metric: HealthMetric) => {
    const row = logs.find((l) => l.metric === metric);
    return row ? row.value.toNumber() : null;
  };
  return {
    date,
    sleepHours: value("SLEEP_HOURS"),
    steps: value("STEPS"),
    workoutMin: value("WORKOUT_MIN"),
    workoutType: logs.find((l) => l.metric === "WORKOUT_MIN")?.workoutType ?? null,
    weightKg: value("WEIGHT_KG"),
    waterL: value("WATER_L"),
    mood: entry?.mood ?? null,
    energy: entry?.energy ?? null,
    // Sleep is asked in the morning, so on its own it doesn't count as the day's check-in.
    logged:
      logs.some((l) => l.metric !== "SLEEP_HOURS") || entry?.mood != null || entry?.energy != null,
  };
}

/**
 * Saves the check-in in one transaction: health logs plus mood and energy on
 * the daily entry (API §7.13). A field left out stays as it is; `null` clears it.
 * A goal still waiting for its metric's first value starts from this one.
 */
export async function saveCheckIn(
  userId: string,
  date: string,
  input: CheckInInput,
): Promise<CheckInDto> {
  checkNotFuture(date);
  const dbDate = toDbDate(date);
  await prisma.$transaction(async (tx) => {
    const fields = Object.entries(CHECK_IN_METRICS) as Array<[CheckInField, HealthMetric]>;
    for (const [field, metric] of fields) {
      const value = input[field];
      if (value === undefined) continue;
      if (value === null) {
        await tx.healthLog.deleteMany({
          where: { userId, date: dbDate, metric, source: "MANUAL" },
        });
        continue;
      }
      const workoutType =
        metric === "WORKOUT_MIN" && input.workoutType !== undefined
          ? { workoutType: input.workoutType }
          : {};
      await tx.healthLog.upsert({
        where: { userId_date_metric_source: { userId, date: dbDate, metric, source: "MANUAL" } },
        create: { userId, date: dbDate, metric, value, ...workoutType },
        update: { value, ...workoutType },
      });
      await setHealthGoalStart(tx, userId, metric);
    }
    if (input.workoutMin === undefined && input.workoutType !== undefined) {
      await tx.healthLog.updateMany({
        where: { userId, date: dbDate, metric: "WORKOUT_MIN", source: "MANUAL" },
        data: { workoutType: input.workoutType },
      });
    }
    if (input.mood !== undefined || input.energy !== undefined) {
      const ratings = {
        ...(input.mood !== undefined ? { mood: input.mood } : {}),
        ...(input.energy !== undefined ? { energy: input.energy } : {}),
      };
      await tx.dailyEntry.upsert({
        where: { userId_date: { userId, date: dbDate } },
        create: { userId, date: dbDate, ...ratings },
        update: ratings,
      });
    }
  });
  return getCheckIn(userId, date);
}

export interface TrendDto {
  points: Array<{ date: string; value: number }>;
  average: number | null;
  /** Workout only: days in a row with a workout. */
  streak?: number;
}

export async function trends(
  userId: string,
  metric: HealthMetric,
  days: number,
  today = todayIst(),
): Promise<TrendDto> {
  const from = addDays(today, -(days - 1));
  const rows = await prisma.healthLog.findMany({
    where: {
      userId,
      metric,
      source: "MANUAL",
      date: { gte: toDbDate(from), lte: toDbDate(today) },
    },
    orderBy: { date: "asc" },
    select: { date: true, value: true },
  });
  const points = rows.map((r) => ({ date: fromDbDate(r.date), value: r.value.toNumber() }));
  const result = { points, average: averageOf(points.map((p) => p.value)) };
  if (metric !== "WORKOUT_MIN") return result;
  const workoutDays = await prisma.healthLog.findMany({
    where: { userId, metric, value: { gt: 0 }, date: { lte: toDbDate(today) } },
    orderBy: { date: "desc" },
    take: 366,
    select: { date: true },
  });
  return {
    ...result,
    streak: workoutStreak(
      workoutDays.map((d) => fromDbDate(d.date)),
      today,
    ),
  };
}

export interface RangeHealth {
  sleepAverage: number | null;
  stepsAverage: number | null;
  workoutDays: number;
  latestWeight: number | null;
  checkInDays: number;
}

/** A range's health numbers for the weekly review, detectors and the coach (FR-REV-02). */
export async function rangeHealth(userId: string, from: string, to: string): Promise<RangeHealth> {
  const rows = await prisma.healthLog.findMany({
    where: { userId, source: "MANUAL", date: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { date: "asc" },
    select: { date: true, metric: true, value: true },
  });
  const of = (m: HealthMetric) => rows.filter((r) => r.metric === m).map((r) => r.value.toNumber());
  return {
    sleepAverage: averageOf(of("SLEEP_HOURS")),
    stepsAverage: averageOf(of("STEPS")),
    workoutDays: of("WORKOUT_MIN").filter((v) => v > 0).length,
    latestWeight: of("WEIGHT_KG").at(-1) ?? null,
    checkInDays: new Set(rows.map((r) => fromDbDate(r.date))).size,
  };
}

/**
 * Each metric's latest value and 7-day average, for goals measured by a
 * health metric (FR-GOL-01): weight uses the latest value, the rest the average.
 */
export async function metricValues(
  userId: string,
  today = todayIst(),
): Promise<Map<HealthMetric, { latest: number | null; average7: number | null }>> {
  const from = addDays(today, -6);
  const [latest, week] = await Promise.all([
    prisma.healthLog.findMany({
      where: { userId, source: "MANUAL", date: { lte: toDbDate(today) } },
      orderBy: { date: "desc" },
      distinct: ["metric"],
      select: { metric: true, value: true },
    }),
    prisma.healthLog.findMany({
      where: { userId, source: "MANUAL", date: { gte: toDbDate(from), lte: toDbDate(today) } },
      select: { metric: true, value: true },
    }),
  ]);
  const result = new Map<HealthMetric, { latest: number | null; average7: number | null }>();
  for (const row of latest) {
    result.set(row.metric, {
      latest: row.value.toNumber(),
      average7: averageOf(
        week.filter((w) => w.metric === row.metric).map((w) => w.value.toNumber()),
      ),
    });
  }
  return result;
}
