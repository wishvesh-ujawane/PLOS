import { QUOTED_IN_CHAT } from "@/lib/chat";
import { INBOX_MAX_LENGTH, INBOX_PREVIEW_LENGTH } from "@/lib/validations/inbox";

/**
 * Long notes on the phone (PRD FR-INB-01, DESIGN §14.3): an item over 500
 * characters shows only its start in lists, opens to its full text, and can't
 * become one task or project. Pure.
 */
export const LONG_NOTE_REASON = "A long note can't be turned into one task or project.";

/** How much of a note names it in Sync, Sync issues and notices. */
export const LABEL_LENGTH = 80;
/** A row shows two lines; more is only slower to draw and to read out. */
const ROW_LENGTH = 200;
const TITLE_LENGTH = 200;
const CHUNK_LENGTH = 1500;

/** `truncated`: the server sent only the start. Answers saved by older versions have none. */
interface Note {
  content: string;
  truncated?: boolean | undefined;
}

/** Cuts without splitting an emoji in two. */
const cut = (text: string, length: number) => text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The start of a text on one line, ending with "…" when there is more. */
export function startOf(text: string, length: number): string {
  const all = text.trimStart();
  // A few times the length is enough, however long the text is.
  const head = all.slice(0, length * 4);
  const line = oneLine(head);
  if (line.length <= length && all.slice(head.length).trim() === "") return line;
  return `${cut(line, length).trimEnd()}…`;
}

export function isLongNote(note: Note): boolean {
  return note.truncated === true || note.content.length > INBOX_PREVIEW_LENGTH;
}

export function rowTitle(note: Note): string {
  if (!isLongNote(note)) return note.content;
  const start = startOf(note.content, ROW_LENGTH);
  return start.endsWith("…") ? start : `${start}…`;
}

/** The title of a task or project made from a note (as on the web). */
export function titleFrom(content: string): string {
  return cut(oneLine(content), TITLE_LENGTH);
}

export function deleteMessage(note: Note & { attachmentCount?: number | undefined }): string {
  const what = isLongNote(note) ? "the whole note" : "the item";
  const deletes =
    (note.attachmentCount ?? 0) > 0
      ? `This deletes ${what} and its files. `
      : isLongNote(note)
        ? "This deletes the whole note. "
        : "";
  return `${deletes}This can't be undone. ${QUOTED_IN_CHAT}`;
}

/** What to say when a capture is too long. Nothing is ever cut to fit. */
export function tooLong(content: string): string | null {
  const over = content.length - INBOX_MAX_LENGTH;
  if (over <= 0) return null;
  return `Keep it under 100,000 characters. This is ${over.toLocaleString("en-IN")} over.`;
}

/** The text an opened note shows, and why the rest of it is missing, if it is. */
export function noteText(
  note: Note,
  full: string | undefined,
  { online, failed }: { online: boolean; failed: boolean },
): { text: string; missing: "offline" | "loading" | "failed" | null } {
  if (!note.truncated) return { text: note.content, missing: null };
  if (full !== undefined) return { text: full, missing: null };
  return { text: `${note.content}…`, missing: !online ? "offline" : failed ? "failed" : "loading" };
}

/**
 * A text in pieces that are drawn as they are scrolled to, so a very long note
 * stays usable. Each piece is its own block on screen, so a piece ends at a line
 * break where it can (the break itself is left out), else after a space.
 */
export function noteChunks(text: string, length: number = CHUNK_LENGTH): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > length) {
    const newline = rest.lastIndexOf("\n", length);
    if (newline > 0) {
      chunks.push(rest.slice(0, newline));
      rest = rest.slice(newline + 1);
      continue;
    }
    const space = rest.lastIndexOf(" ", length - 1);
    const piece = cut(rest, space > 0 ? space + 1 : length);
    chunks.push(piece);
    rest = rest.slice(piece.length);
  }
  chunks.push(rest);
  return chunks;
}
