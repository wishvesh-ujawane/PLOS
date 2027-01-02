import { bodyFrom, formFrom, type NoteForm, type NoteSource } from "@/features/library/note-form";
import {
  noteCreateSchema,
  type NoteCreateInput,
  type NoteUpdateInput,
} from "@/lib/validations/note";
import { pick } from "~/features/shared/edits";
import { hasAllText, type Note } from "./schemas";

/**
 * The Library form (DESIGN §14.9a): the web's rules for what it starts with and
 * what it saves, checked on the phone because a change made offline has no server
 * to check it until later. Pure.
 */
export type NoteFieldErrors = Partial<Record<keyof NoteForm, string>>;

/** The web's rule for a new item and for "To Library": a saved link becomes a resource. */
export function newNoteForm(source?: NoteSource | null): NoteForm {
  return formFrom(null, source);
}

export function noteForm(note: Note | null): NoteForm {
  return formFrom(
    note && {
      ...note,
      outcome: note.outcome ?? null,
      reviewedAt: note.reviewedAt ?? null,
      truncated: !hasAllText(note),
      attachmentCount: note.attachmentCount ?? 0,
      // Not read by the form; the web's type also describes their text (B-04).
      attachments: undefined,
    },
  );
}

export type NoteFormResult =
  { ok: true; body: NoteCreateInput } | { ok: false; fields: NoteFieldErrors };

/** The body for POST /api/notes (API §7.6b), or the fields to fix. */
export function checkNoteForm(form: NoteForm): NoteFormResult {
  const parsed = noteCreateSchema.safeParse(bodyFrom(form));
  if (parsed.success) return { ok: true, body: parsed.data };
  const fields: NoteFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in form && !(key in fields)) {
      fields[key as keyof NoteForm] = issue.message;
    }
  }
  return { ok: false, fields };
}

/**
 * The body for PATCH /api/notes/:id: only the fields the owner changed, and never
 * from a note whose text is only partly here.
 */
export function checkNoteEdit(
  form: NoteForm,
  changed: readonly (keyof NoteForm)[],
  note: Note,
): { ok: true; title: string; patch: NoteUpdateInput } | Extract<NoteFormResult, { ok: false }> {
  if (!hasAllText(note)) {
    return { ok: false, fields: { body: "Connect once to load the whole text before editing." } };
  }
  const checked = checkNoteForm(form);
  if (!checked.ok) return checked;
  return { ok: true, title: checked.body.title, patch: pick(checked.body, changed) };
}
