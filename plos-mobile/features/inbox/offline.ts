import { queueAction } from "~/lib/sync/registry";

/**
 * Inbox changes that work offline (ARCHITECTURE §19.5, PRD FR-MOB-04). A
 * capture waits in the queue and is sent when the phone is online. Anything
 * not listed here is online-only.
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
