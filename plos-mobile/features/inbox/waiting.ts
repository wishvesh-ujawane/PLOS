import { inboxCreateSchema, inboxUpdateSchema } from "@/lib/validations/inbox";
import type { QueuedChange } from "~/lib/sync/outbox";
import { captureToInbox, deleteInboxItem, setInboxState } from "./offline";
import type { InboxItem, InboxView } from "./schemas";

/** An Inbox row with whether a change to it is still waiting to be sent (DESIGN §17.2). */
export interface InboxRow extends InboxItem {
  waiting: boolean;
}

const ITEM_PATH = /^\/api\/inbox\/([^/]+)$/;

function itemId(change: QueuedChange): string | null {
  return ITEM_PATH.exec(change.path)?.[1] ?? null;
}

/**
 * The saved list with this phone's waiting changes laid over it (ARCHITECTURE
 * §19.5): captures appear at the top of New, parked or moved items leave the
 * list they left, and deleted items disappear. Pure.
 */
export function withWaitingInbox(
  items: readonly InboxItem[],
  view: InboxView,
  waiting: readonly QueuedChange[],
): InboxRow[] {
  let rows: InboxRow[] = items.map((item) => ({ ...item, waiting: false }));
  for (const change of waiting) {
    if (change.action === captureToInbox.name) {
      const body = inboxCreateSchema.safeParse(change.body);
      if (view !== "NEW" || !change.createsId || !body.success) continue;
      const id = change.createsId;
      rows = [
        {
          id,
          content: body.data.content,
          state: "NEW",
          createdAt: change.createdAt,
          waiting: true,
        },
        ...rows.filter((row) => row.id !== id),
      ];
    } else if (change.action === setInboxState.name) {
      const id = itemId(change);
      const body = inboxUpdateSchema.safeParse(change.body);
      if (!id || !body.success) continue;
      const state = body.data.state;
      rows = rows
        .filter((row) => row.id !== id || !state || state === view)
        .map((row) => (row.id === id ? { ...row, waiting: true } : row));
    } else if (change.action === deleteInboxItem.name) {
      const id = itemId(change);
      rows = rows.filter((row) => row.id !== id);
    }
  }
  return rows;
}
