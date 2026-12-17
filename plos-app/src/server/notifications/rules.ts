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
