import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { NOTE_BODY_MAX, NOTE_KINDS, NOTE_TITLE_MAX, OUTCOME_ENTRY_MAX } from "@/lib/notes";
import { expectedUpdatedAt } from "./expected-version";

/** Library items (API §7.6b). Unknown fields are rejected. */
const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const noNul = (text: string) => !text.includes("\u0000");
const UNREADABLE = "Remove the unreadable characters.";
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-IN")} characters.`)
    .refine(noNul, UNREADABLE)
    .transform((v) => v || null)
    .nullable()
    .optional();

const noteFields = {
  kind: z.enum(NOTE_KINDS).optional(),
  title: z
    .string()
    .trim()
    .min(1, "Enter a title.")
    .max(NOTE_TITLE_MAX, "Keep it under 200 characters.")
    .refine(noNul, UNREADABLE),
  body: z
    .string()
    .max(NOTE_BODY_MAX, "Keep it under 100,000 characters.")
    .refine(noNul, UNREADABLE)
    .optional(),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "Use a web address starting with https://")
    .transform((v) => v || null)
    .nullable()
    .optional(),
  pillarId: id.nullable().optional(),
  options: optionalText(10_000),
  reasoning: optionalText(10_000),
  expected: optionalText(10_000),
  reviewOn: isoDate.nullable().optional(),
  useWithAi: z.boolean().optional(),
};

export const noteCreateSchema = z.object(noteFields).strict();

export const noteUpdateSchema = z
  .object({ ...noteFields, title: noteFields.title.optional(), expectedUpdatedAt })
  .strict();

export const notesQuerySchema = z
  .object({
    kind: z.enum(NOTE_KINDS).optional(),
    q: z.string().trim().max(100, "Keep it under 100 characters.").optional(),
    cursor: z
      .string()
      .regex(/^\d{1,6}$/, "Invalid cursor.")
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

/** "Review it" on a decision (FR-LIB-02). */
export const noteReviewSchema = z
  .object({
    outcome: z
      .string()
      .transform((v) => v.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, "Say what happened.")
          .max(OUTCOME_ENTRY_MAX, "Keep it under 10,000 characters.")
          .refine(noNul, UNREADABLE),
      ),
    sameAgain: z.enum(["YES", "NO", "PARTLY"], "Choose Yes, No or Partly."),
    reviewOn: isoDate.nullable().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const noteParamsSchema = z.object({ id });

export type NoteCreateInput = z.infer<typeof noteCreateSchema>;
export type NoteUpdateInput = z.infer<typeof noteUpdateSchema>;
export type NoteReviewInput = z.infer<typeof noteReviewSchema>;
