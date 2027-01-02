import { plainPreview } from "@/lib/note-format";
import { NOTE_TITLE_MAX, type NoteKind } from "@/lib/notes";
import type { Note } from "./use-notes";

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

export function formFrom(n: Note | null, source?: NoteSource | null): NoteForm {
  const text = source?.content ?? "";
  const firstLine = plainPreview(text.trim().split("\n")[0] ?? "").trim();
  // A short single line is all title; anything more is kept word for word as the text.
  const onlyTitle = text.trim() === firstLine && firstLine.length <= NOTE_TITLE_MAX;
  return {
    kind: n?.kind ?? "NOTE",
    title: n?.title ?? firstLine.slice(0, NOTE_TITLE_MAX).replace(/[\uD800-\uDBFF]$/, ""),
    body: n?.body ?? (onlyTitle ? "" : text),
    url: n?.url ?? "",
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
