import type { Note as WebNote } from "@/features/library/use-notes";
import { NOTE_KINDS, reviewDue } from "@/lib/notes";
import { z } from "zod";
import { attachmentSchema, type Attachment } from "~/features/inbox/schemas";

/**
 * Library answers (API §7.6b), checked on arrival. Fields the server may add are
 * ignored, and the ones a saved copy may lack are optional.
 */
export type Note = Pick<
  WebNote,
  | "id"
  | "kind"
  | "title"
  | "body"
  | "url"
  | "pillarId"
  | "options"
  | "reasoning"
  | "expected"
  | "reviewOn"
  | "useWithAi"
  | "updatedAt"
> & {
  /** Past reviews of a decision (format: lib/notes.ts); missing in older saved copies. */
  outcome?: string | null | undefined;
  reviewedAt?: string | null | undefined;
  /** Anything but `false` means `body` may hold only the start of the text. */
  truncated?: boolean | undefined;
  attachmentCount?: number | undefined;
  /** In `GET /api/notes/:id` and the answer to a PATCH only. */
  attachments?: Attachment[] | undefined;
};

export const noteSchema: z.ZodType<Note> = z.object({
  id: z.string(),
  kind: z.enum(NOTE_KINDS),
  title: z.string(),
  body: z.string(),
  truncated: z.boolean().optional(),
  url: z.string().nullable(),
  pillarId: z.string().nullable(),
  options: z.string().nullable(),
  reasoning: z.string().nullable(),
  expected: z.string().nullable(),
  reviewOn: z.string().nullable(),
  outcome: z.string().nullish(),
  reviewedAt: z.string().nullish(),
  useWithAi: z.boolean(),
  updatedAt: z.string(),
  attachmentCount: z.number().int().optional(),
  attachments: z.array(attachmentSchema).optional(),
});

export const notePageSchema = z.object({
  items: z.array(noteSchema),
  nextCursor: z.string().nullable(),
});

export type NotePage = z.infer<typeof notePageSchema>;

/**
 * Whether all of the text is here. Only then may it be edited: saving a cut text
 * back would lose the rest.
 */
export const hasAllText = (note: Pick<Note, "truncated">): boolean => note.truncated === false;

export const fileCountOf = (note: Pick<Note, "attachments" | "attachmentCount">): number =>
  note.attachments?.length ?? note.attachmentCount ?? 0;

export const reviewIsDue = (note: Pick<Note, "reviewOn" | "reviewedAt">, today: string): boolean =>
  reviewDue({ reviewOn: note.reviewOn, reviewedAt: note.reviewedAt ?? null }, today);
