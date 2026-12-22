import { describe, expect, it } from "vitest";
import { docToText, joinText, keepBoth, tiptapDocSchema, textToDoc } from "./tiptap";

describe("tiptap documents", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Morning" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Walked " },
          { type: "text", text: "5 km", marks: [{ type: "bold" }] },
        ],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Tea" }] }],
          },
        ],
      },
    ],
  };

  it("accepts editor documents and rejects HTML or the wrong shape", () => {
    expect(tiptapDocSchema.safeParse(doc).success).toBe(true);
    expect(tiptapDocSchema.safeParse("<p>hi</p>").success).toBe(false);
    expect(tiptapDocSchema.safeParse({ type: "paragraph" }).success).toBe(false);
    expect(
      tiptapDocSchema.safeParse({ type: "doc", content: [{ type: "p", onclick: "x" }] }).success,
    ).toBe(false);
  });

  it("rejects documents over 200 KB", () => {
    const big = textToDoc("x".repeat(210 * 1024));
    expect(tiptapDocSchema.safeParse(big).success).toBe(false);
  });

  it("derives plain text, one line per block", () => {
    expect(docToText(doc)).toBe("Morning\nWalked 5 km\nTea");
    expect(docToText({ content: [] })).toBe("");
  });

  it("builds a document from plain text", () => {
    expect(docToText(textToDoc("One\n\nTwo"))).toBe("One\nTwo");
  });

  it("joins two plain texts, without repeating one inside the other", () => {
    expect(joinText("Walked", "Read a book")).toBe("Walked\nRead a book");
    expect(joinText("Walked", "Walked and read")).toBe("Walked and read");
    expect(joinText("Walked and read", "Walked")).toBe("Walked and read");
    expect(joinText(null, "Mine")).toBe("Mine");
  });

  it("combines two versions without losing or repeating a line", () => {
    const both = keepBoth(textToDoc("Morning\nOn the web"), textToDoc("Morning\nOn the phone"));
    expect(docToText(both)).toBe("On the web\nMorning\nOn the phone");
    expect(keepBoth({ type: "doc" }, textToDoc("Only mine"))).toEqual(textToDoc("Only mine"));
  });
});
