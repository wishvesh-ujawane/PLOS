import { z } from "zod";
import { noteCreateSchema } from "./note";
import { projectCreateSchema } from "./project";
import { taskCreateSchema } from "./task";

/** Inbox (API §7.6, PRD FR-INB-01..02). Unknown fields are rejected. */
export const INBOX_MAX_LENGTH = 100_000;
/** Longer items are "brain dumps": lists carry this much, and they can't be converted. */
export const INBOX_PREVIEW_LENGTH = 500;

/**
 * V2 §9.1: long or multi-line text is kept exactly as written. A short single
 * line is trimmed, as before.
 */
const content = z
  .string()
  .max(INBOX_MAX_LENGTH, "Keep it under 100,000 characters.")
  .refine((text) => text.trim() !== "", "Write something to capture.")
  // Postgres text can't hold the NUL character.
  .refine((text) => !text.includes("\u0000"), "Remove the unreadable characters.")
  .transform((text) =>
    text.length > INBOX_PREVIEW_LENGTH || text.includes("\n") ? text : text.trim(),
  );

export const inboxCreateSchema = z.object({ content }).strict();

/** A batch of imported notes (API §7.6); the client keeps a batch under these limits. */
export const inboxImportSchema = z
  .object({ items: z.array(content).min(1).max(50) })
  .strict()
  .refine(({ items }) => items.reduce((sum, item) => sum + item.length, 0) <= 1_000_000, {
    message: "That's too much at once.",
    path: ["items"],
  });

export const inboxUpdateSchema = z
  .object({ content: content.optional(), state: z.enum(["NEW", "PARKED"]).optional() })
  .strict();

export const inboxQuerySchema = z
  .object({
    state: z.enum(["NEW", "PARKED"]).optional(),
    cursor: z
      .string()
      .regex(/^\d{1,6}$/, "Invalid cursor.")
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const inboxConvertSchema = z.discriminatedUnion("to", [
  z.object({ to: z.literal("TASK"), fields: taskCreateSchema }).strict(),
  z.object({ to: z.literal("PROJECT"), fields: projectCreateSchema }).strict(),
  z.object({ to: z.literal("NOTE"), fields: noteCreateSchema }).strict(),
]);

/** One suggestion from a sorted note, still waiting (API §7.6). */
export interface Suggestion {
  id: string;
  kind: "ACTION" | "MEMORY";
  type: string;
  title: string;
  /** Money, health, people or private life (FR-INB-06): "Accept all" leaves it waiting. */
  needsReview: boolean;
  /** For `note.create` only. */
  noteKind?: "NOTE" | "DECISION";
}

/** API §7.6: which part of a long note to sort. */
export const inboxSortSchema = z.object({ part: z.number().int().min(1).default(1) }).strict();

/** The answer to sorting one part of a note (API §7.6). */
export interface SortResult {
  /** Everything from this note that still waits, whichever part suggested it. */
  suggestions: Suggestion[];
  part: number;
  parts: number;
  /** A list in this part's answer was full, so the note may hold more. */
  more: boolean;
}

export const inboxParamsSchema = z.object({ id: z.string().min(1) });

export type InboxUpdateInput = z.infer<typeof inboxUpdateSchema>;
export type InboxConvertInput = z.infer<typeof inboxConvertSchema>;
