import "server-only";

/**
 * Server-only parts of the notification rules. When a notification is due is
 * decided by the pure rules in `@/lib/notifications`, which the Android app
 * shares (ARCHITECTURE §19.6).
 */
export const APPROVAL_WAIT_MS = 24 * 60 * 60 * 1000;

/** `type:refId:slot:channel` (DATABASE §10.3): one send per notification, slot and channel. */
export function logKey(type: string, refId: string, slot: string, channel: string): string {
  return `${type}:${refId}:${slot}:${channel}`;
}

/** The Android app sets its reminders this many days ahead (ARCHITECTURE §19.6). */
const APP_PLANS_DAYS = 7;

/** Whether an Android app still has reminders set: it registered again within the last week. */
export function appIsThere(lastSeenAt: Date | null, now: Date): boolean {
  if (!lastSeenAt) return false;
  return now.getTime() - lastSeenAt.getTime() <= APP_PLANS_DAYS * 24 * 60 * 60 * 1000;
}
