import type { SyncIssue } from "~/lib/sync/outbox";

/**
 * Why the server didn't accept a change, in Sync issues (DESIGN §17.2): "This
 * changed on another device", the field error, or the server's safe message.
 */
export function issueReason(issue: SyncIssue): string {
  switch (issue.kind) {
    case "conflict":
      return "This changed on another device.";
    case "invalid": {
      const field = issue.fields ? Object.values(issue.fields)[0] : undefined;
      return field ?? issue.message;
    }
    case "refused":
      return issue.message;
    case "stuck":
      return "PLOS couldn't save this after several tries.";
    default: {
      const exhaustive: never = issue.kind;
      return exhaustive;
    }
  }
}

/** What "Keep mine" does to a journal entry, which isn't obvious from its name. */
export function keepMineNote(label: string): string | null {
  return label.startsWith("Journal for")
    ? "Keep mine keeps your text and adds what's new on the server."
    : null;
}
