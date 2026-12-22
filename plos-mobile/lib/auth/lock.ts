/**
 * App lock timing (PRD FR-MOB-10, DESIGN §17.6): the app locks when it opens
 * and after 5 minutes in the background. Pure.
 */
export const LOCK_AFTER_MS = 5 * 60_000;
/** The `meta` key holding the owner's choice; off unless set to "on". */
export const LOCK_KEY = "appLock";

/** Back on screen: lock again when it was away for 5 minutes or more. */
export function lockOnReturn(leftAt: number | null, now: number): boolean {
  return leftAt !== null && now - leftAt >= LOCK_AFTER_MS;
}
