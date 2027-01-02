import { z } from "zod";

/**
 * The Inbox answers the app reads (API §7.6), checked on arrival (AGENTS §9).
 * The web has no shared response type for these yet, so the shape follows API.md.
 */
export const inboxStateSchema = z.enum(["NEW", "PARKED", "CONVERTED"]);

export const attachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
});

export type Attachment = z.infer<typeof attachmentSchema>;

export const inboxItemSchema = z.object({
  id: z.string(),
  content: z.string(),
  /** The list sends only the first 500 characters. Answers saved by older versions lack it. */
  truncated: z.boolean().optional(),
  /** Older servers and saved answers lack both. */
  attachmentCount: z.number().int().optional(),
  /** In `GET /api/inbox/:id` only. */
  attachments: z.array(attachmentSchema).optional(),
  state: inboxStateSchema,
  createdAt: z.string(),
});

export const signedUploadSchema = z.object({
  uploadUrl: z.string(),
  path: z.string(),
  expiresAt: z.string(),
});

export const fileUrlSchema = z.object({ url: z.string().startsWith("https://") });

export type InboxItem = z.infer<typeof inboxItemSchema>;
export type InboxView = "NEW" | "PARKED";

export const inboxListSchema = z.array(inboxItemSchema);
