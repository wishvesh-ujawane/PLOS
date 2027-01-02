import { queueAction } from "~/lib/sync/registry";
import { LABEL_LENGTH, startOf } from "./long-note";
import type { InboxView } from "./schemas";

// Labels are stored in the queue and shown in Sync issues: a long note is named by its start.
const named = (content: string) => startOf(content, LABEL_LENGTH);

/**
 * Inbox changes that work offline (ARCHITECTURE §19.5, PRD FR-MOB-04): capture,
 * park or move back, and delete wait in the queue and are sent when the phone
 * is online. Turning an item into a task or project is online-only.
 *
 * Keeping photos and PDFs with an item is online-only too (FR-MOB-06, upload.ts): the
 * server signs each upload and checks the bytes, and a file can't wait in the queue.
 * So a capture with files creates its item online, and says so when offline.
 */
export const captureToInbox = queueAction<{ content: string }>("inbox.create", {
  creates: true,
  build: ({ content }) => ({
    method: "POST",
    path: "/api/inbox",
    body: { content },
    label: `Inbox: ${named(content)}`,
  }),
});

export const setInboxState = queueAction<{ id: string; content: string; state: InboxView }>(
  "inbox.state",
  {
    build: ({ id, content, state }) => ({
      method: "PATCH",
      path: `/api/inbox/${id}`,
      body: { state },
      label: `${state === "PARKED" ? "Park" : "Move back to New"}: ${named(content)}`,
    }),
  },
);

export const deleteInboxItem = queueAction<{ id: string; content: string }>("inbox.delete", {
  build: ({ id, content }) => ({
    method: "DELETE",
    path: `/api/inbox/${id}`,
    label: `Delete: ${named(content)}`,
  }),
});
