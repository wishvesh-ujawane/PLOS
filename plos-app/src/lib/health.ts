import { addDays, addMonths, diffDays } from "./dates";
import { isoWeekday } from "./habits";

/**
 * Health rules shared by the server and the client (PRD §7.11). Pure.
 * PLOS logs and charts values; it never interprets them medically.
 */
export const HEALTH_METRICS = [
  "SLEEP_HOURS",
  "STEPS",
  "WORKOUT_MIN",
  "WEIGHT_KG",
  "WATER_L",
] as const;
export type HealthMetric = (typeof HEALTH_METRICS)[number];

export const METRIC_LABELS: Record<HealthMetric, string> = {
  SLEEP_HOURS: "Sleep",
  STEPS: "Steps",
  WORKOUT_MIN: "Workout",
  WEIGHT_KG: "Weight",
  WATER_L: "Water",
};

export const METRIC_UNITS: Record<HealthMetric, string> = {
  SLEEP_HOURS: "hrs",
  STEPS: "steps",
  WORKOUT_MIN: "min",
  WEIGHT_KG: "kg",
  WATER_L: "L",
};

/** Plausible ranges (DATABASE §8.5 CHECKs). */
export const METRIC_LIMITS: Record<HealthMetric, { min: number; max: number }> = {
  SLEEP_HOURS: { min: 0, max: 24 },
  STEPS: { min: 0, max: 100_000 },
  WORKOUT_MIN: { min: 0, max: 1440 },
  WEIGHT_KG: { min: 20, max: 300 },
  WATER_L: { min: 0, max: 15 },
};

/** Check-in fields → metrics (FR-HLT-01). */
export const CHECK_IN_METRICS = {
  sleepHours: "SLEEP_HOURS",
  steps: "STEPS",
  workoutMin: "WORKOUT_MIN",
  weightKg: "WEIGHT_KG",
  waterL: "WATER_L",
} as const satisfies Record<string, HealthMetric>;
export type CheckInField = keyof typeof CHECK_IN_METRICS;

export const TREND_DAYS = [7, 30, 90] as const;

/** A dose not recorded 2 hours after its time is MISSED (DATABASE §8.7). */
export const MISSED_AFTER_MINUTES = 120;

/** Below this 7-day sleep average the coach and the low-sleep nudge step in (PRD §8.6). */
export const SLEEP_TARGET_HOURS = 7;

export const WELLNESS_DISCLAIMER = "General wellness guidance, not medical advice.";

export function isHealthMetric(value: string): value is HealthMetric {
  return (HEALTH_METRICS as readonly string[]).includes(value);
}

/** Average of the logged values, to 1 decimal; null with none. */
export function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

/**
 * Days in a row with a workout, ending today, or yesterday while today has
 * none yet (FR-HLT-02).
 */
export function workoutStreak(workoutDays: Iterable<string>, today: string): number {
  const days = new Set(workoutDays);
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

export interface MedicationSchedule {
  timesMin: number[];
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  active: boolean;
}

/** The medication's times on `date` (empty when it isn't taken that day). */
export function doseTimesOn(m: MedicationSchedule, date: string): number[] {
  if (!m.active || date < m.startDate || (m.endDate !== null && date > m.endDate)) return [];
  if (m.daysOfWeek.length > 0 && !m.daysOfWeek.includes(isoWeekday(date))) return [];
  return [...m.timesMin].sort((a, b) => a - b);
}

/** Next due date from the last one and the interval; null without both (DATABASE §8.8). */
export function nextDueFrom(
  lastDoneOn: string | null,
  intervalMonths: number | null,
): string | null {
  if (!lastDoneOn || !intervalMonths) return null;
  return addMonths(lastDoneOn, intervalMonths);
}

/** Days until a checkup is due (negative when overdue). */
export function daysUntil(dueOn: string, today: string): number {
  return diffDays(today, dueOn);
}
