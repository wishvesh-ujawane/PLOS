/**
 * Whitelist formatter for AI text (ARCHITECTURE §9.8). AI output is plain
 * text: only paragraphs, bullet and numbered lists, **bold** and links to
 * PLOS's own pages are recognised. Everything else stays literal text, which
 * React escapes, so model output can never become HTML.
 */
export type AiInline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string };

export type AiBlock =
  { type: "p"; inline: AiInline[] } | { type: "ul" | "ol"; items: AiInline[][] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,2}[.)]\s+(.*)$/;
/** Same-origin paths only: "/tasks", "/finance?tab=budgets"; never "//host" or a scheme. */
const INTERNAL_PATH = /^\/(?!\/)[A-Za-z0-9\-._~/?#=&%]*$/;
const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function isInternalPath(href: string): boolean {
  return INTERNAL_PATH.test(href);
}

export function parseInline(text: string): AiInline[] {
  const out: AiInline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push({ type: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) {
      out.push({ type: "bold", text: m[1] });
    } else {
      const label = m[2] ?? "";
      const href = m[3] ?? "";
      out.push(
        isInternalPath(href) ? { type: "link", text: label, href } : { type: "text", text: label },
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

type ListBlock = { type: "ul" | "ol"; items: AiInline[][] };

export function parseAiText(source: string): AiBlock[] {
  const blocks: AiBlock[] = [];
  let paragraph: string[] = [];
  let list: ListBlock | null = null;

  for (const raw of [...source.replace(/\r\n?/g, "\n").split("\n"), ""]) {
    const bullet = BULLET.exec(raw);
    const item = bullet ?? NUMBERED.exec(raw);
    const type = item ? (bullet ? "ul" : "ol") : null;
    const line = raw.trim();
    // A paragraph ends at a blank line or a list item; a list at anything but its own items.
    if (paragraph.length > 0 && (!line || item)) {
      blocks.push({ type: "p", inline: parseInline(paragraph.join(" ")) });
      paragraph = [];
    }
    if (list && list.type !== type) {
      blocks.push(list);
      list = null;
    }
    if (item && type) {
      list ??= { type, items: [] };
      list.items.push(parseInline((item[1] ?? "").trim()));
    } else if (line) {
      paragraph.push(line);
    }
  }
  return blocks;
}
