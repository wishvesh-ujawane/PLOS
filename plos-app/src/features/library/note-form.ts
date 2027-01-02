import { findLink, sharedLink } from "@/lib/links";
import { plainPreview } from "@/lib/note-format";
import { NOTE_TITLE_MAX, type NoteKind } from "@/lib/notes";
import type { Note } from "./use-notes";

/** The longest link the Library takes (API §7.6b). */
const NOTE_URL_MAX = 2000;

/** An Inbox item being turned into a Library item (FR-LIB-03). */
export interface NoteSource {
  id: string;
  content: string;
}

export interface NoteForm {
  kind: NoteKind;
  title: string;
  body: string;
  url: string;
  pillarId: string;
  options: string;
  reasoning: string;
  expected: string;
  reviewOn: string;
  useWithAi: boolean;
}

export const BODY_LABELS: Record<NoteKind, string> = {
  NOTE: "Note",
  DECISION: "What you decided",
  RESOURCE: "Why it's worth keeping",
};

/** The fields only a decision has (FR-LIB-02), with their names. */
export const DECISION_FIELDS = [
  ["options", "Other options you had"],
  ["reasoning", "Why this one"],
  ["expected", "What you expect to happen"],
] as const;

/**
 * The Link field is a resource's. It also shows while it has an error: the link is
 * saved whatever the type, and a save that fails has to say where.
 */
export const showsLink = (kind: NoteKind, error: string | undefined): boolean =>
  kind === "RESOURCE" || error !== undefined;

/** "To Library" names a field after the request's `fields`, e.g. `fields.url` (API §5). */
export function formErrors(errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(errors).map(([key, message]) => [key.replace(/^fields\./, ""), message]),
  );
}

export function formFrom(n: Note | null, source?: NoteSource | null): NoteForm {
  const text = source?.content ?? "";
  // A saved link becomes a resource, if the link fits its field (B-03).
  const shared = sharedLink(text);
  const link = shared && shared.url.length <= NOTE_URL_MAX ? shared : null;
  const firstLine = plainPreview(text.trim().split("\n")[0] ?? "").trim();
  const fits = firstLine.length <= NOTE_TITLE_MAX;
  // The title and the link fields, or a short line without a link, can hold all of it.
  // Anything more is kept word for word as the text.
  const saidElsewhere = link
    ? link.title === null || (link.title === firstLine && fits)
    : text.trim() === firstLine && fits && !findLink(text);
  const title = link?.title === null ? link.site : firstLine;
  return {
    kind: n?.kind ?? (link ? "RESOURCE" : "NOTE"),
    title: n?.title ?? title.slice(0, NOTE_TITLE_MAX).replace(/[\uD800-\uDBFF]$/, ""),
    body: n?.body ?? (saidElsewhere ? "" : text),
    url: n?.url ?? link?.url ?? "",
    pillarId: n?.pillarId ?? "",
    options: n?.options ?? "",
    reasoning: n?.reasoning ?? "",
    expected: n?.expected ?? "",
    reviewOn: n?.reviewOn ?? "",
    useWithAi: n?.useWithAi ?? true,
  };
}

export function bodyFrom(form: NoteForm) {
  const decision = form.kind === "DECISION";
  return {
    kind: form.kind,
    title: form.title,
    body: form.body,
    url: form.url,
    pillarId: form.pillarId || null,
    options: decision ? form.options : null,
    reasoning: decision ? form.reasoning : null,
    expected: decision ? form.expected : null,
    reviewOn: decision ? form.reviewOn || null : null,
    useWithAi: form.useWithAi,
  };
}
