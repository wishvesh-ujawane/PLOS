import { addDays, diffDays } from "./dates";

/** 90-day focus and vision-date rules (PRD FR-BRD-05..06, DATABASE §6.2–6.3). Client-safe. */
export const FOCUS_DAYS = 90;
export const VISION_SOON_DAYS = 7;

export function focusEndDate(startDate: string): string {
  return addDays(startDate, FOCUS_DAYS - 1);
}

/** Day X of 90 (1-based), clamped to the 90 days; the start may be in the future (day 0). */
export function focusDayNumber(startDate: string, today: string): number {
  return Math.max(0, Math.min(FOCUS_DAYS, diffDays(startDate, today) + 1));
}

export function focusEnded(endDate: string, today: string): boolean {
  return today > endDate;
}

/** "soon" within 7 days (including today), "passed" after the date, else null. */
export function visionDateStage(
  targetDate: string | null,
  today: string,
): "soon" | "passed" | null {
  if (targetDate === null) return null;
  const days = diffDays(today, targetDate);
  if (days < 0) return "passed";
  return days <= VISION_SOON_DAYS ? "soon" : null;
}
