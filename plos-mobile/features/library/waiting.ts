import type { NoteKind } from "@/lib/notes";
import { noteCreateSchema, noteUpdateSchema } from "@/lib/validations/note";
import type { QueuedChange } from "~/lib/sync/outbox";
import { definedOnly } from "~/lib/sync/overlay";
import { createNote, deleteNote, updateNote } from "./offline";
import { hasAllText, type Note } from "./schemas";

/**
 * Library items with this phone's waiting changes laid over the saved answers
 * (ARCHITECTURE §19.5), and searching what is saved. Pure.
 */
export type ShownNote = Note & { waiting: boolean };

export type LibraryView = "ALL" | NoteKind;

const ITEM_PATH = /^\/api\/notes\/([^/]+)$/;
const NO_DECISION = {
  options: null,
  reasoning: null,
  expected: null,
  reviewOn: null,
  outcome: null,
  reviewedAt: null,
};

/** The item a waiting create will make. */
export function noteFromCreate(change: QueuedChange): Note | null {
  if (change.action !== createNote.name || !change.createsId) return null;
  const parsed = noteCreateSchema.safeParse(change.body);
  if (!parsed.success) return null;
  const b = parsed.data;
  const kind = b.kind ?? "NOTE";
  return {
    id: change.createsId,
    kind,
    title: b.title,
    body: b.body ?? "",
    // The phone wrote it, so it has all of it.
    truncated: false,
    url: b.url ?? null,
    pillarId: b.pillarId ?? null,
    ...(kind === "DECISION"
      ? {
          options: b.options ?? null,
          reasoning: b.reasoning ?? null,
          expected: b.expected ?? null,
          reviewOn: b.reviewOn ?? null,
        }
      : NO_DECISION),
    useWithAi: b.useWithAi ?? true,
    updatedAt: change.createdAt,
    attachmentCount: 0,
    attachments: [],
  };
}

/** One waiting change applied to the item it names; `null` when it deletes it. */
function applyToNote(note: Note, change: QueuedChange): Note | null {
  if (change.action === deleteNote.name) return null;
  if (change.action !== updateNote.name) return note;
  const parsed = noteUpdateSchema.safeParse(change.body);
  if (!parsed.success) return note;
  const patch = definedOnly(parsed.data);
  // Only the keys the edit sets are in `patch`, each with the item's type.
  const next = { ...note, ...patch } as Note;
  // As the server does it: only a decision keeps these.
  const cleared = next.kind === "DECISION" ? {} : NO_DECISION;
  return { ...next, ...cleared, ...(patch.body === undefined ? {} : { truncated: false }) };
}

const noteId = (change: QueuedChange) => ITEM_PATH.exec(change.path)?.[1];

export function queryWords(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Every word is somewhere in what is saved of the item (the fields the server searches). */
export function matches(note: Note, words: readonly string[]): boolean {
  const { title, body, url, options, reasoning, expected, outcome } = note;
  const text = [title, body, url, options, reasoning, expected, outcome]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * A list with the waiting changes over it: new items at the top, changed ones in
 * place, deleted ones gone. Rows the server sent unchanged are already filtered
 * by it, unless `filterAll` (the saved copy isn't).
 */
export function withWaitingNotes(
  items: readonly Note[],
  waiting: readonly QueuedChange[],
  { view, words, filterAll }: { view: LibraryView; words: readonly string[]; filterAll: boolean },
): ShownNote[] {
  let rows: ShownNote[] = items.map((note) => ({ ...note, waiting: false }));
  for (const change of waiting) {
    const created = noteFromCreate(change);
    if (created) {
      rows = [{ ...created, waiting: true }, ...rows.filter((row) => row.id !== created.id)];
      continue;
    }
    const id = noteId(change);
    if (!id) continue;
    rows = rows.flatMap((row) => {
      if (row.id !== id) return [row];
      const next = applyToNote(row, change);
      return next ? [{ ...next, waiting: true }] : [];
    });
  }
  return rows.filter(
    (row) =>
      (!filterAll && !row.waiting) ||
      ((view === "ALL" || row.kind === view) && matches(row, words)),
  );
}

/** One item with the waiting changes over it; `null` when unknown or deleted. */
export function withWaitingNote(
  saved: Note | null,
  id: string,
  waiting: readonly QueuedChange[],
): ShownNote | null {
  let note: ShownNote | null = saved ? { ...saved, waiting: false } : null;
  for (const change of waiting) {
    const created = noteFromCreate(change);
    if (created) {
      if (created.id === id) note = { ...created, waiting: true };
    } else if (note && noteId(change) === id) {
      const next = applyToNote(note, change);
      note = next ? { ...next, waiting: true } : null;
    }
  }
  return note;
}

/** Whether `next` may take the place of the copy held: never only the start over all of it. */
export function replaces(next: Note, held: Note | null): boolean {
  return held === null || !hasAllText(held) || hasAllText(next);
}

/**
 * Which copy of the open item the screen shows. While it is being typed over, or
 * while an item made on this phone gets its real id, the whole copy seen before
 * stays until another whole one arrives, so typed text never ends up on top of
 * nothing or of a cut text.
 */
export function copyToShow<T extends Note>(
  current: T | null,
  held: T | null,
  { editing, beingSent, gone }: { editing: boolean; beingSent: boolean; gone: boolean },
): T | null {
  if (gone && !editing) return null;
  if (!editing && !beingSent) return current;
  return current && replaces(current, held) ? current : held;
}

/**
 * Everything saved on the phone, newest change first: the rows of every list seen,
 * each with all of its text where the item was opened.
 */
export function storedNotes(listed: readonly Note[], opened: readonly Note[]): Note[] {
  const byId = new Map<string, Note>();
  for (const note of [...listed, ...opened]) {
    const known = byId.get(note.id);
    const better =
      !known ||
      (hasAllText(note) && !hasAllText(known)) ||
      (hasAllText(note) === hasAllText(known) && note.updatedAt > known.updatedAt);
    if (better) byId.set(note.id, note);
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
