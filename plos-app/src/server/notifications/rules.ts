import "server-only";

/**
 * When notifications are due (PRD FR-NOT-01, FR-NOT-04; ARCHITECTURE §5.6).
 * Pure. A scheduled type is due from its time for a few hours (a late or
 * missed tick still sends it), never during quiet hours: a time inside quiet
 * hours waits for them to end. Medicine reminders ignore quiet hours and are
 * due for an hour from the dose time.
 */
export const SEND_WINDOW_MIN = 180;
export const MEDICATION_WINDOW_MIN = 60;
export const CHECKUP_LEAD_DAYS = [14, 3, 0] as const;
export const APPROVAL_WAIT_MS = 24 * 60 * 60 * 1000;

export interface QuietHours {
  startMin: number;
  endMin: number;
}

/** Quiet hours may wrap midnight (default 22:30–06:30). */
export function inQuietHours(minutes: number, quiet: QuietHours): boolean {
  if (quiet.startMin === quiet.endMin) return false;
  return quiet.startMin < quiet.endMin
    ? minutes >= quiet.startMin && minutes < quiet.endMin
    : minutes >= quiet.startMin || minutes < quiet.endMin;
}

export function scheduledDue(timeMin: number, minutesIst: number, quiet: QuietHours): boolean {
  return (
    minutesIst >= timeMin &&
    minutesIst < timeMin + SEND_WINDOW_MIN &&
    !inQuietHours(minutesIst, quiet)
  );
}

export function medicationDue(doseMin: number, minutesIst: number): boolean {
  return minutesIst >= doseMin && minutesIst < doseMin + MEDICATION_WINDOW_MIN;
}

export function checkupDue(daysUntilDue: number): boolean {
  return (CHECKUP_LEAD_DAYS as readonly number[]).includes(daysUntilDue);
}

export function keyDateDue(daysAway: number, leadDays: readonly number[]): boolean {
  return daysAway === 0 || leadDays.includes(daysAway);
}

/** `type:refId:slot:channel` (DATABASE §10.3): one send per notification, slot and channel. */
export function logKey(type: string, refId: string, slot: string, channel: string): string {
  return `${type}:${refId}:${slot}:${channel}`;
}
