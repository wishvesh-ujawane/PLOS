import { formatTime, relativeDayInText, todayIst } from "@/lib/dates";
import type { SyncStatus } from "~/lib/sync/runner";

/** The sync line on the Sync card (DESIGN §17.2). Pure. */
export function syncSummary(status: SyncStatus, now: Date = new Date()): string {
  if (status.sending) return "Syncing…";
  const pending = status.waiting - status.issues;
  const parts: string[] = [];
  if (!status.online) parts.push("You're offline");
  if (pending > 0) parts.push(`${pending} ${pending === 1 ? "change" : "changes"} waiting`);
  if (status.issues > 0) {
    parts.push(`${status.issues} ${status.issues === 1 ? "needs" : "need"} your attention`);
  }
  if (status.lastSyncedAt) {
    const at = new Date(status.lastSyncedAt);
    const day = todayIst(at);
    parts.push(
      day === todayIst(now)
        ? `Last synced ${formatTime(at)}`
        : `Last synced ${relativeDayInText(day, todayIst(now))} at ${formatTime(at)}`,
    );
  } else {
    parts.push("Not synced yet");
  }
  return parts.join(" · ");
}

/** The warning before signing out with changes still waiting (DESIGN §17.2). */
export function signOutWarning(waiting: number): string | null {
  if (waiting === 0) return null;
  return waiting === 1
    ? "1 change hasn't been sent yet. Signing out will discard it."
    : `${waiting} changes haven't been sent yet. Signing out will discard them.`;
}
