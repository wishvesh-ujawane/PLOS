import { addDays, diffDays, isIsoDate, weekStart } from "@/lib/dates";

/**
 * Weekly review rules (PRD §7.4). Pure, so the client and the nudge detector
 * share them. A week runs Monday to Sunday (IST).
 */
export const REVIEW_DUE_DAYS = 7;
export const MAX_FOCUS_PILLARS = 3;
export const REVIEW_DRAFT_FROM_MINUTES = 17 * 60;

const SUNDAY = 0;

function weekday(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

export function isMonday(iso: string): boolean {
  return isIsoDate(iso) && weekday(iso) === 1;
}

export function isSunday(iso: string): boolean {
  return weekday(iso) === SUNDAY;
}

/**
 * The week a review started today is about: Friday to Sunday review the
 * current week; Monday to Thursday catch up on the week that just ended.
 */
export function reviewWeekFor(today: string): string {
  const day = weekday(today);
  const current = weekStart(today);
  return day === 0 || day >= 5 ? current : addDays(current, -7);
}

export function weekEndOf(start: string): string {
  return addDays(start, 6);
}

/**
 * FR-REV-01: due 7 days after the last finalised review; with none yet, due on
 * Sundays (the prompt day).
 */
export function isReviewDue(lastFinalisedOn: string | null, today: string): boolean {
  if (lastFinalisedOn === null) return isSunday(today);
  return diffDays(lastFinalisedOn, today) >= REVIEW_DUE_DAYS;
}
