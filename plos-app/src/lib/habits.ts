import { addDays } from "./dates";

/**
 * Habit rules shared by the API, the Habits page and the nudges (PRD
 * FR-HAB-01, DATABASE §6.10–6.11). Days are IST `YYYY-MM-DD`. Client-safe.
 */
export const WORK_MODES = ["WFH", "WFO", "SATURDAY", "SUNDAY"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  WFH: "Work from home",
  WFO: "Office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

export const RITUAL_TYPES = ["MORNING", "EVENING"] as const;
export type RitualType = (typeof RITUAL_TYPES)[number];

/** ISO weekday ("1" = Monday … "7" = Sunday) → work mode (`users.work_mode_by_weekday`). */
export type WeekdayModes = Record<string, string>;

/** Streaks look back at most this far. */
export const STREAK_LOOKBACK_DAYS = 366;

export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Whether a habit applies on a day: no work modes means every day. */
export function appliesOn(workModes: readonly string[], day: string, modes: WeekdayModes): boolean {
  if (workModes.length === 0) return true;
  const mode = modes[String(isoWeekday(day))];
  return mode !== undefined && workModes.includes(mode);
}

/**
 * Consecutive applicable days that were done, ending yesterday. Days the habit
 * doesn't apply to are skipped, so a weekday habit isn't broken by a weekend.
 */
export function streakBefore(
  doneDays: Iterable<string>,
  today: string,
  applies: (day: string) => boolean,
): number {
  const done = new Set(doneDays);
  let streak = 0;
  for (let i = 1; i <= STREAK_LOOKBACK_DAYS; i++) {
    const day = addDays(today, -i);
    if (!applies(day)) continue;
    if (!done.has(day)) break;
    streak++;
  }
  return streak;
}

/** The streak shown today: yesterday's run, plus today once it's done. */
export function currentStreak(
  doneDays: Iterable<string>,
  today: string,
  applies: (day: string) => boolean,
): number {
  const days = [...doneDays];
  return streakBefore(days, today, applies) + (days.includes(today) ? 1 : 0);
}
