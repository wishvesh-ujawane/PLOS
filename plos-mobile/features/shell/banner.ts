import { formatTime, relativeDayInText, todayIst } from "@/lib/dates";
import type { SyncStatus } from "~/lib/sync/runner";

/**
 * The page banner on Android (DESIGN §17.2): at most one, by priority
 * Offline > Session > Sync issues > AI paused > Update available > Stale data.
 * Session ends sign the app out (401), and AI and stale-data banners belong to
 * screens that don't exist yet, so this picks between the first and third.
 */
export type Banner = { kind: "offline"; message: string } | { kind: "issues"; message: string };

function savedWhen(lastSyncedAt: string, now: Date): string {
  const at = new Date(lastSyncedAt);
  const day = todayIst(at);
  const today = todayIst(now);
  return day === today
    ? `at ${formatTime(at)}`
    : `${relativeDayInText(day, today)} at ${formatTime(at)}`;
}

export function pageBanner(status: SyncStatus, now: Date = new Date()): Banner | null {
  if (!status.online) {
    return {
      kind: "offline",
      message: status.lastSyncedAt
        ? `You're offline. Showing what was saved ${savedWhen(status.lastSyncedAt, now)}.`
        : "You're offline.",
    };
  }
  if (status.issues > 0) {
    return {
      kind: "issues",
      message:
        status.issues === 1
          ? "1 change needs your attention."
          : `${status.issues} changes need your attention.`,
    };
  }
  return null;
}
