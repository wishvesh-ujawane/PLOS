import type { DailyEntry, JournalEntry } from "@/features/journal/use-journal";
import { tiptapDocSchema } from "@/lib/tiptap";
import { z } from "zod";

/** Daily check-in and journal answers (API §7.7), typed against the web's DTOs. */
export const dailyEntrySchema: z.ZodType<DailyEntry> = z.object({
  date: z.string(),
  oneThing: z.string().nullable(),
  oneThingDone: z.boolean(),
  oneThingDoneAt: z.string().nullable(),
  did: z.string().nullable(),
  offTrack: z.string().nullable(),
  mood: z.number().nullable(),
  energy: z.number().nullable(),
  updatedAt: z.string(),
});

/** The document is checked with the shared Tiptap schema, so the editor can read its nodes. */
export const journalEntrySchema = z.object({
  date: z.string(),
  contentJson: tiptapDocSchema,
  contentText: z.string(),
  updatedAt: z.string(),
  // Keeps the inferred Tiptap node types while checking the shape against the web's DTO.
}) satisfies z.ZodType<JournalEntry>;

export const entriesSchema = z.array(dailyEntrySchema);

export type JournalDoc = z.infer<typeof journalEntrySchema>;

export type { DailyEntry, JournalEntry };

/** The fields the check-in saves (the server's `dailyEntrySchema`, API §7.7). */
export interface DailyEntryFields {
  oneThing?: string;
  oneThingDone?: boolean;
  did?: string;
  offTrack?: string;
  mood?: number | null;
  energy?: number | null;
}
