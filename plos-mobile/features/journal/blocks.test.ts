import type { TiptapNode } from "@/lib/tiptap";
import { describe, expect, it } from "vitest";
import { fromBlocks, textToInline, toBlocks, type Block } from "./blocks";

let n = 0;
const key = () => `b${++n}`;
const text = (value: string, bold = false): TiptapNode => ({
  type: "text",
  text: value,
  ...(bold ? { marks: [{ type: "bold" }] } : {}),
});
const paragraph = (...content: TiptapNode[]): TiptapNode => ({ type: "paragraph", content });

describe("journal blocks on the phone (DESIGN §17.3)", () => {
  it("edits paragraphs, headings, lists and bold, and writes the same document back", () => {
    const doc = {
      type: "doc" as const,
      content: [
        { type: "heading", attrs: { level: 2 }, content: [text("Morning")] },
        paragraph(text("Walked "), text("5 km", true), { type: "hardBreak" }, text("then tea")),
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [paragraph(text("Call the bank"))] },
            { type: "listItem", content: [paragraph(text("Book slot"))] },
          ],
        },
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [{ type: "listItem", content: [paragraph(text("First"))] }],
        },
      ],
    };
    const blocks = toBlocks(doc, key);
    expect(blocks.map((b) => [b.kind, b.kind === "readOnly" ? null : b.text])).toEqual([
      ["heading2", "Morning"],
      ["paragraph", "Walked **5 km**\nthen tea"],
      ["bullet", "Call the bank"],
      ["bullet", "Book slot"],
      ["numbered", "First"],
    ]);
    expect(fromBlocks(blocks)).toEqual(doc);
  });

  it("keeps what the phone can't edit read-only and saves it back untouched", () => {
    const italic = paragraph({ type: "text", text: "quietly", marks: [{ type: "italic" }] });
    const quote = { type: "blockquote", content: [paragraph(text("A quote"))] };
    const nested = {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [paragraph(text("Outer")), { type: "bulletList", content: [] }],
        },
      ],
    };
    const blocks = toBlocks({ content: [italic, quote, nested] }, key);
    expect(blocks.map((b) => b.kind)).toEqual(["readOnly", "readOnly", "readOnly"]);
    expect(blocks[1]).toMatchObject({ preview: "A quote" });
    const edited: Block[] = [
      ...blocks,
      { key: key(), kind: "paragraph", text: "Added on the phone" },
    ];
    expect(fromBlocks(edited).content).toEqual([
      italic,
      quote,
      nested,
      paragraph(text("Added on the phone")),
    ]);
  });

  it("turns typed markers into bold, leaving stray ones as text", () => {
    expect(textToInline("a **b** c **d")).toEqual([text("a "), text("b", true), text(" c **d")]);
    expect(textToInline("")).toEqual([]);
    expect(fromBlocks([{ key: "x", kind: "paragraph", text: "" }]).content).toEqual([
      { type: "paragraph" },
    ]);
  });

  it("reads an empty day as no blocks", () => {
    expect(toBlocks(null, key)).toEqual([]);
  });
});
