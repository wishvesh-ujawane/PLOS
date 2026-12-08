import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { tiptapDocSchema } from "@/lib/tiptap";

/** Daily entries and journal (API §7.7, §4). Unknown fields are rejected. */
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-IN")} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
const scale = z.number().int().min(1, "Use 1 to 5.").max(5, "Use 1 to 5.").nullable().optional();
const expectedUpdatedAt = z.string().datetime().optional();

export const dateParamsSchema = z.object({ date: isoDate });

export const entriesQuerySchema = z.object({ from: isoDate, to: isoDate }).strict();

export const dailyEntrySchema = z
  .object({
    oneThing: text(500),
    oneThingDone: z.boolean().optional(),
    did: text(10_000),
    offTrack: text(10_000),
    mood: scale,
    energy: scale,
    expectedUpdatedAt,
  })
  .strict();

export const journalSchema = z.object({ contentJson: tiptapDocSchema, expectedUpdatedAt }).strict();

export type DailyEntryInput = z.infer<typeof dailyEntrySchema>;
export type JournalInput = z.infer<typeof journalSchema>;
