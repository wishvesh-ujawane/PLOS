import { queueAction } from "~/lib/sync/registry";
import type { InboxView } from "./schemas";

/**
 * Inbox changes that work offline (ARCHITECTURE §19.5, PRD FR-MOB-04): capture,
 * park or move back, and delete wait in the queue and are sent when the phone
 * is online. Turning an item into a task or project is online-only.
 */
export const captureToInbox = queueAction<{ content: string }>("inbox.create", {
  creates: true,
  build: ({ content }) => ({
    method: "POST",
    path: "/api/inbox",
    body: { content },
    label: `Inbox: ${content}`,
  }),
});

export const setInboxState = queueAction<{ id: string; content: string; state: InboxView }>(
  "inbox.state",
  {
    build: ({ id, content, state }) => ({
      method: "PATCH",
      path: `/api/inbox/${id}`,
      body: { state },
      label: `${state === "PARKED" ? "Park" : "Move back to New"}: ${content}`,
    }),
  },
);

export const deleteInboxItem = queueAction<{ id: string; content: string }>("inbox.delete", {
  build: ({ id, content }) => ({
    method: "DELETE",
    path: `/api/inbox/${id}`,
    label: `Delete: ${content}`,
  }),
});
