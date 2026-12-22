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

/**
 * Whether a habit applies on a day: no work modes and no weekdays means every
 * day. `dayMode` is the work mode the owner chose for that day, if any
 * (FR-PLN-01); it wins over the weekday's usual one.
 */
export function appliesOn(
  workModes: readonly string[],
  day: string,
  modes: WeekdayModes,
  daysOfWeek: readonly number[] = [],
  dayMode?: string | null,
): boolean {
  if (daysOfWeek.length > 0 && !daysOfWeek.includes(isoWeekday(day))) return false;
  if (workModes.length === 0) return true;
  const mode = dayMode ?? modes[String(isoWeekday(day))];
  return mode !== undefined && workModes.includes(mode);
}

export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** "Mon, Wed, Fri" or "Weekdays"; empty for every day (FR-HAB-02). */
export function weekdaysLabel(daysOfWeek: readonly number[]): string {
  const days = [...new Set(daysOfWeek)].sort((a, b) => a - b);
  if (days.length === 0 || days.length === 7) return "";
  if (days.join() === "1,2,3,4,5") return "Weekdays";
  if (days.join() === "6,7") return "Weekends";
  return days.map((d) => WEEKDAY_SHORT[d - 1]).join(", ");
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
