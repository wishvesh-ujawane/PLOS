import { diffDays } from "./dates";

/** Learning alert thresholds (PRD FR-LRN-02). Client-safe. */
export const VOUCHER_ALERT_DAYS = 30;
export const EXAM_ALERT_DAYS = 14;

export const LEARNING_TYPES = ["COURSE", "BOOK", "SKILL", "CERTIFICATION"] as const;
export const LEARNING_STATUSES = ["ACTIVE", "COMPLETED", "PAUSED", "DROPPED"] as const;
export const VOUCHER_CURRENCIES = ["INR", "USD"] as const;

/** Only items still being worked on get alerts. */
export function alertsApply(status: string, archived: boolean): boolean {
  return !archived && (status === "ACTIVE" || status === "PAUSED");
}

/** Days until `date` when it's today or within `withinDays`; otherwise null (passed or far off). */
export function daysWithin(date: string | null, today: string, withinDays: number): number | null {
  if (date === null) return null;
  const days = diffDays(today, date);
  return days >= 0 && days <= withinDays ? days : null;
}
