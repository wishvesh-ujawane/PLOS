import { docToText, type TiptapDoc, type TiptapNode } from "@/lib/tiptap";

/**
 * The journal on a phone (DESIGN §17.3): the Tiptap document as a list of
 * blocks. Paragraphs, headings (2 and 3) and bulleted or numbered list items
 * are edited as text, with bold written `**like this**` and line breaks kept.
 * Anything else the web editor made (italic, quotes, code, nested lists, …) is
 * a read-only block saved back untouched, so formatting made on the web is
 * never lost by opening the day on the phone. Pure.
 */
export type EditableKind = "paragraph" | "heading2" | "heading3" | "bullet" | "numbered";

export type Block =
  | { key: string; kind: EditableKind; text: string }
  | { key: string; kind: "readOnly"; node: TiptapNode; preview: string };

const BOLD = /\*\*([^*]+?)\*\*/g;

/** Inline content as marked text, or null if it has something the phone can't edit. */
function inlineToText(nodes: readonly TiptapNode[] | undefined): string | null {
  let text = "";
  for (const node of nodes ?? []) {
    if (node.type === "hardBreak") {
      text += "\n";
      continue;
    }
    if (node.type !== "text" || node.text === undefined || node.text.includes("**")) return null;
    const marks = node.marks ?? [];
    if (marks.some((m) => m.type !== "bold" || m.attrs)) return null;
    text += marks.length > 0 ? `**${node.text}**` : node.text;
  }
  return text;
}

/** Marked text as Tiptap inline content: bold runs and hard breaks. */
export function textToInline(text: string): TiptapNode[] {
  const nodes: TiptapNode[] = [];
  const pushText = (value: string, bold: boolean) => {
    value.split("\n").forEach((line, i) => {
      if (i > 0) nodes.push({ type: "hardBreak" });
      if (line)
        nodes.push({ type: "text", text: line, ...(bold ? { marks: [{ type: "bold" }] } : {}) });
    });
  };
  let last = 0;
  for (const match of text.matchAll(BOLD)) {
    pushText(text.slice(last, match.index), false);
    pushText(match[1] ?? "", true);
    last = match.index + match[0].length;
  }
  pushText(text.slice(last), false);
  return nodes;
}

function withContent(
  type: string,
  content: TiptapNode[],
  attrs?: Record<string, unknown>,
): TiptapNode {
  return { type, ...(attrs ? { attrs } : {}), ...(content.length > 0 ? { content } : {}) };
}

/** The text of a list item that is exactly one plain paragraph, or null. */
function listItemText(item: TiptapNode): string | null {
  const [only, ...rest] = item.content ?? [];
  if (item.type !== "listItem" || item.attrs || rest.length > 0) return null;
  if (!only) return "";
  if (only.type !== "paragraph" || only.attrs) return null;
  return inlineToText(only.content);
}

export function toBlocks(doc: { content?: TiptapNode[] } | null, nextKey: () => string): Block[] {
  const blocks: Block[] = [];
  const readOnly = (node: TiptapNode) =>
    blocks.push({
      key: nextKey(),
      kind: "readOnly",
      node,
      preview: docToText({ content: [node] }),
    });

  for (const node of doc?.content ?? []) {
    if (node.type === "paragraph" && !node.attrs) {
      const text = inlineToText(node.content);
      if (text !== null) blocks.push({ key: nextKey(), kind: "paragraph", text });
      else readOnly(node);
    } else if (node.type === "heading" && (node.attrs?.level === 2 || node.attrs?.level === 3)) {
      const text = Object.keys(node.attrs).length === 1 ? inlineToText(node.content) : null;
      if (text !== null) {
        blocks.push({
          key: nextKey(),
          kind: node.attrs.level === 2 ? "heading2" : "heading3",
          text,
        });
      } else readOnly(node);
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      const start = node.attrs?.start;
      const plainList =
        node.type === "bulletList" ? !node.attrs : start === undefined || start === 1;
      const texts = plainList ? (node.content ?? []).map(listItemText) : [null];
      if (texts.length > 0 && texts.every((t): t is string => t !== null)) {
        const kind = node.type === "bulletList" ? "bullet" : "numbered";
        for (const text of texts) blocks.push({ key: nextKey(), kind, text });
      } else readOnly(node);
    } else {
      readOnly(node);
    }
  }
  return blocks;
}

export function fromBlocks(blocks: readonly Block[]): TiptapDoc {
  const content: TiptapNode[] = [];
  let list: TiptapNode | null = null;
  const listItem = (type: "bulletList" | "orderedList", value: string) => {
    if (!list || list.type !== type) {
      list = { type, ...(type === "orderedList" ? { attrs: { start: 1 } } : {}), content: [] };
      content.push(list);
    }
    list.content?.push({
      type: "listItem",
      content: [withContent("paragraph", textToInline(value))],
    });
  };
  for (const block of blocks) {
    switch (block.kind) {
      case "bullet":
        listItem("bulletList", block.text);
        continue;
      case "numbered":
        listItem("orderedList", block.text);
        continue;
      case "readOnly":
        content.push(block.node);
        break;
      case "paragraph":
        content.push(withContent("paragraph", textToInline(block.text)));
        break;
      case "heading2":
      case "heading3":
        content.push(
          withContent("heading", textToInline(block.text), {
            level: block.kind === "heading2" ? 2 : 3,
          }),
        );
        break;
      default: {
        const exhaustive: never = block;
        return exhaustive;
      }
    }
    list = null;
  }
  return { type: "doc", content };
}
