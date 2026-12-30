/**
 * How a saved note is shown (DESIGN §8.31). The text is stored as written; this
 * only reads it. JSON is laid out, anything else is read as Markdown. Pure.
 */
export type NoteInline =
  | { type: "text" | "code"; text: string }
  | { type: "bold" | "italic"; parts: NoteInline[] }
  | { type: "link"; text: string; href: string };

export type NoteBlock =
  | { type: "p"; lines: NoteInline[][] }
  | { type: "heading"; level: number; inline: NoteInline[] }
  | { type: "quote"; lines: NoteInline[][] }
  | { type: "pre"; text: string }
  | { type: "rule" }
  | { type: "list"; ordered: boolean; items: NoteItem[] };

export interface NoteItem {
  /** Nesting, 0 to 2. */
  depth: number;
  /** Set for "- [ ]" and "- [x]" lines. */
  checked?: boolean;
  /** The number written before an ordered item. */
  number?: number;
  inline: NoteInline[];
}

/** The laid-out text of a JSON object or array, otherwise `null`. */
export function formatJson(text: string): string | null {
  if (!/^\s*[[{]/.test(text)) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

// Every repeat is bounded or stops at its own closing mark, so long lines stay quick.
const INLINE =
  /`([^`\n]+)`|\*\*(?=\S)((?:[^*\n]|\*(?!\*)){1,500}?)\*\*|\*(?=[^\s*])([^*\n]{1,500}?)\*|\[([^[\]\n]{0,300})\]\((https?:\/\/[^\s)]{1,2000})\)|(https?:\/\/[^\s<>()[\]]{1,2000})/g;

export function parseInline(line: string): NoteInline[] {
  const parts: NoteInline[] = [];
  let from = 0;
  for (const match of line.matchAll(INLINE)) {
    const [whole, code, bold, italic, label, href, bare] = match;
    if (match.index > from) parts.push({ type: "text", text: line.slice(from, match.index) });
    if (code !== undefined) parts.push({ type: "code", text: code });
    else if (bold !== undefined) parts.push({ type: "bold", parts: parseInline(bold) });
    else if (italic !== undefined) parts.push({ type: "italic", parts: parseInline(italic) });
    else if (href !== undefined) parts.push({ type: "link", text: label || href, href });
    else if (bare !== undefined) parts.push({ type: "link", text: bare, href: bare });
    from = match.index + whole.length;
  }
  if (from < line.length) parts.push({ type: "text", text: line.slice(from) });
  return parts;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const ITEM = /^(\s*)(?:[-*+]|(\d{1,4})[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

export function parseNote(text: string): NoteBlock[] {
  const lines = text.split(/\r\n?|\n/);
  const blocks: NoteBlock[] = [];
  let open = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const previous = open ? blocks.at(-1) : undefined;
    open = true;
    if (line.trim() === "") {
      open = false;
      continue;
    }
    // Fenced code and tables keep their spacing.
    if (line.trimStart().startsWith("```")) {
      const body: string[] = [];
      for (i += 1; i < lines.length && !lines[i]!.trimStart().startsWith("```"); i += 1) {
        body.push(lines[i]!);
      }
      blocks.push({ type: "pre", text: body.join("\n") });
      open = false;
      continue;
    }
    if (line.startsWith("|")) {
      const table = [line];
      while (lines[i + 1]?.startsWith("|")) table.push(lines[(i += 1)]!);
      blocks.push({ type: "pre", text: table.join("\n") });
      open = false;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const [, marks = "", title = ""] = heading;
      blocks.push({ type: "heading", level: marks.length, inline: parseInline(title) });
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const [, indent = "", number, box, rest = ""] = item;
      const ordered = number !== undefined;
      const entry: NoteItem = {
        depth: Math.min(2, Math.floor(indent.length / 2)),
        inline: parseInline(rest),
        ...(box === undefined ? {} : { checked: box !== " " }),
        ...(ordered ? { number: Number(number) } : {}),
      };
      if (previous?.type === "list" && previous.ordered === ordered) previous.items.push(entry);
      else blocks.push({ type: "list", ordered, items: [entry] });
      continue;
    }
    const quoted = line.startsWith(">");
    const inline = parseInline(quoted ? line.replace(/^>\s?/, "") : line);
    const type = quoted ? "quote" : "p";
    if (previous?.type === type) previous.lines.push(inline);
    else blocks.push({ type, lines: [inline] });
  }
  return blocks;
}

/** Whether the formatted view differs from the text itself. */
export function isFormatted(blocks: NoteBlock[]): boolean {
  return blocks.some(
    (block) => block.type !== "p" || block.lines.some((l) => l.some((p) => p.type !== "text")),
  );
}

/** A preview line without Markdown marks. */
export function plainPreview(text: string): string {
  return text
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+(?:\[[ xX]\][ \t]+)?|```.*$)/gm, "")
    .replace(/\[([^[\]\n]{0,300})\]\(https?:\/\/[^\s)]{1,2000}\)/g, "$1")
    .replace(/\*\*|`/g, "");
}
