import { z } from "zod";

/**
 * The Inbox answers the app reads (API §7.6), checked on arrival (AGENTS §9).
 * The web has no shared response type for these yet, so the shape follows API.md.
 */
export const inboxStateSchema = z.enum(["NEW", "PARKED", "CONVERTED"]);

export const inboxItemSchema = z.object({
  id: z.string(),
  content: z.string(),
  /** The list sends only the first 500 characters. Answers saved by older versions lack it. */
  truncated: z.boolean().optional(),
  state: inboxStateSchema,
  createdAt: z.string(),
});

export type InboxItem = z.infer<typeof inboxItemSchema>;
export type InboxView = "NEW" | "PARKED";

export const inboxListSchema = z.array(inboxItemSchema);
