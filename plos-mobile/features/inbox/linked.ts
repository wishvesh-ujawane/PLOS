import type { QueuedChange } from "~/lib/sync/outbox";
import type { InboxItem, InboxView } from "./schemas";
import { withWaitingInbox, type InboxRow } from "./waiting";

/** The item a link names (`/inbox?item=<id>`, a search result), or why it isn't shown yet. */
export type Linked =
  | { status: "ready"; row: InboxRow; view: InboxView }
  | { status: "loading" | "offline" | "gone" | "failed" };

/**
 * The item as the list on screen has it, else as it was read by its id, with
 * this phone's waiting changes: it may have been parked or deleted here. Pure.
 */
export function linkedItem(
  id: string,
  view: InboxView,
  rows: readonly InboxRow[],
  fetched: InboxItem | undefined,
  waiting: readonly QueuedChange[],
  { online, status }: { online: boolean; status: number | null },
): Linked {
  const listed = rows.find((row) => row.id === id);
  if (listed) return { status: "ready", row: listed, view };
  if (status === 404) return { status: "gone" };
  if (fetched) {
    const own: InboxView = fetched.state === "PARKED" ? "PARKED" : "NEW";
    for (const list of [own, own === "NEW" ? "PARKED" : "NEW"] as const) {
      const row = withWaitingInbox([fetched], list, waiting)[0];
      if (row) return { status: "ready", row, view: list };
    }
    return { status: "gone" };
  }
  if (!online) return { status: "offline" };
  return { status: status === null ? "loading" : "failed" };
}
