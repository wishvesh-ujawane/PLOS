import { z } from "zod";

export const journalUpsertSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mood: z.string().max(10).nullable().optional(),
  contentText: z.string().max(50_000).optional().default(""),
  // Allow either an explicit Tiptap-style doc or auto-build from contentText.
  contentJson: z.unknown().optional(),
});

export type JournalUpsertInput = z.infer<typeof journalUpsertSchema>;
