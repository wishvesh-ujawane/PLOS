import { INBOX_MAX_LENGTH } from "@/lib/validations/inbox";

/**
 * Turns exported note files into inbox texts (V2 §9.1 "Import once", ADL #63).
 * Pure: the browser reads the file, so a large export is never uploaded whole.
 */
export const IMPORT_BATCH_ITEMS = 50;
export const IMPORT_BATCH_CHARS = 1_000_000;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Cuts at line ends where it can; no character is dropped or added. */
export function splitLong(whole: string, max = INBOX_MAX_LENGTH): string[] {
  const parts: string[] = [];
  let rest = whole;
  while (rest.length > max) {
    const newline = rest.lastIndexOf("\n", max - 1);
    let end = newline > 0 ? newline + 1 : max;
    // Never between the two halves of one character.
    if (/[\uD800-\uDBFF]/.test(rest.charAt(end - 1))) end -= 1;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...parts, rest];
}

/** One Google Keep note (one JSON file in Takeout); trashed and empty ones give nothing. */
function keepNote(note: Json): string[] {
  if (note.isTrashed === true) return [];
  const list = Array.isArray(note.listContent)
    ? note.listContent
        .filter(isObject)
        .map((line) => `- [${line.isChecked === true ? "x" : " "}] ${text(line.text)}`)
        .join("\n")
    : "";
  const whole = [text(note.title), text(note.textContent), list].filter(Boolean).join("\n\n");
  return whole ? [whole] : [];
}

/** One ChatGPT conversation: the branch on screen, from its last message back. */
function conversation(chat: Json): string[] {
  const nodes = isObject(chat.mapping) ? chat.mapping : {};
  const lines: string[] = [];
  const seen = new Set<string>();
  let id = text(chat.current_node);
  while (id && !seen.has(id)) {
    seen.add(id);
    const node = nodes[id];
    if (!isObject(node)) break;
    const message = isObject(node.message) ? node.message : {};
    const role = isObject(message.author) ? text(message.author.role) : "";
    const content = isObject(message.content) ? message.content : {};
    const said = Array.isArray(content.parts) ? content.parts.map(text).filter(Boolean) : [];
    if ((role === "user" || role === "assistant") && said.length > 0) {
      lines.push(`${role === "user" ? "You" : "ChatGPT"}: ${said.join("\n")}`);
    }
    id = text(node.parent);
  }
  if (lines.length === 0) return [];
  return [[text(chat.title), ...lines.reverse()].filter(Boolean).join("\n\n")];
}

function fromJson(data: unknown): string[] | null {
  if (Array.isArray(data)) {
    const chats = data.filter(isObject).filter((c) => isObject(c.mapping));
    return chats.length > 0 ? chats.flatMap(conversation) : null;
  }
  if (isObject(data) && ("textContent" in data || "listContent" in data)) return keepNote(data);
  return null;
}

/** The texts in one file, or `null` when PLOS can't read this kind of file. */
export function notesFromFile(name: string, body: string): string[] | null {
  const clean = body.replace(/^\uFEFF/, "").replaceAll("\u0000", "");
  const lower = name.toLowerCase();
  let notes: string[] | null = null;
  if (/\.(md|markdown|txt)$/.test(lower)) notes = [clean];
  else if (lower.endsWith(".json")) {
    try {
      // Keep and ChatGPT exports are read; any other JSON is one note, as written.
      notes = fromJson(JSON.parse(clean)) ?? [clean];
    } catch {
      return null;
    }
  }
  return notes?.flatMap((note) => splitLong(note)).filter((note) => note.trim() !== "") ?? null;
}

/** Request-sized groups (the server takes at most 50 items at a time). */
export function inBatches(notes: string[]): string[][] {
  const batches: string[][] = [];
  let size = 0;
  for (const note of notes) {
    const last = batches.at(-1);
    if (!last || last.length >= IMPORT_BATCH_ITEMS || size + note.length > IMPORT_BATCH_CHARS) {
      batches.push([note]);
      size = note.length;
    } else {
      last.push(note);
      size += note.length;
    }
  }
  return batches;
}
