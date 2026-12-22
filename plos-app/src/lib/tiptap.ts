import { z } from "zod";

/**
 * Tiptap documents (DATABASE §6.14: journal content is Tiptap JSON, never
 * HTML). The schema checks the shape only; node types are whatever the
 * editor's StarterKit produces. Client-safe.
 */
export const MAX_DOC_BYTES = 200 * 1024;

export interface TiptapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: TiptapNode[];
}

const nodeSchema: z.ZodType<TiptapNode> = z.lazy(() =>
  z
    .object({
      type: z.string().min(1).max(50),
      text: z.string().optional(),
      attrs: z.record(z.string(), z.unknown()).optional(),
      marks: z
        .array(
          z.object({
            type: z.string().min(1).max(50),
            attrs: z.record(z.string(), z.unknown()).optional(),
          }),
        )
        .optional(),
      content: z.array(nodeSchema).optional(),
    })
    .strict(),
);

export const tiptapDocSchema = z
  .object({ type: z.literal("doc"), content: z.array(nodeSchema).optional() })
  .strict()
  .refine((doc) => new TextEncoder().encode(JSON.stringify(doc)).length <= MAX_DOC_BYTES, {
    message: "This entry is too long (over 200 KB).",
  });

export type TiptapDoc = z.infer<typeof tiptapDocSchema>;

const BLOCKS = new Set(["paragraph", "heading", "listItem", "blockquote", "codeBlock"]);

/** Plain text for search and AI extraction: one line per block. */
export function docToText(doc: { content?: TiptapNode[] }): string {
  const lines: string[] = [];
  let current = "";
  const walk = (node: TiptapNode) => {
    if (node.type === "text") current += node.text ?? "";
    else if (node.type === "hardBreak") current += "\n";
    for (const child of node.content ?? []) walk(child);
    if (BLOCKS.has(node.type)) {
      lines.push(current);
      current = "";
    }
  };
  for (const node of doc.content ?? []) walk(node);
  if (current) lines.push(current);
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

/** Two versions of one plain-text field, with nothing lost: one inside the other isn't repeated. */
export function joinText(other: string | null | undefined, mine: string): string {
  const [a, b] = [other?.trim() ?? "", mine.trim()];
  if (!a || b.includes(a)) return mine;
  return a.includes(b) ? a : `${a}\n${b}`;
}

/** A document of plain paragraphs (used when text arrives without formatting, e.g. from chat). */
export function textToDoc(text: string): TiptapDoc {
  const paragraphs = text
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    type: "doc",
    content: paragraphs.map((p) => ({ type: "paragraph", content: [{ type: "text", text: p }] })),
  };
}

export function isEmptyDoc(doc: { content?: TiptapNode[] }): boolean {
  return docToText(doc).length === 0;
}

/**
 * Two versions of one day's journal, with nothing lost: the blocks only `other`
 * has come first, then `mine` as it is. Used when both changed (API §3.5).
 */
export function keepBoth(other: TiptapDoc, mine: TiptapDoc): TiptapDoc {
  const own = mine.content ?? [];
  const seen = new Set(own.map((node) => JSON.stringify(node)));
  const missing = (other.content ?? []).filter(
    (node) => docToText({ content: [node] }).length > 0 && !seen.has(JSON.stringify(node)),
  );
  return { type: "doc", content: [...missing, ...own] };
}
