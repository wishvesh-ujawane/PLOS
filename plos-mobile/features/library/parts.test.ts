import { parseNote } from "@/lib/note-format";
import { describe, expect, it } from "vitest";
import { firstParts } from "./parts";

describe("a long formatted note is drawn in parts", () => {
  const checklist = Array.from({ length: 250 }, (_, i) => `- [ ] Step ${i}`).join("\n");
  const blocks = parseNote(`# Packing\n\n${checklist}\n\nLine one\nLine two`);

  it("counts every list item and paragraph line, and cuts inside one", () => {
    const { shown, left } = firstParts(blocks, 100);
    expect(shown.map((b) => b.type)).toEqual(["heading", "list"]);
    expect(shown[1]).toMatchObject({ type: "list" });
    expect(shown[1]?.type === "list" && shown[1].items).toHaveLength(99);
    expect(left).toBe(153);
  });

  it("reaches the end, keeping everything in order", () => {
    const { shown, left } = firstParts(blocks, 252);
    expect(shown.at(-1)).toMatchObject({ type: "p", lines: [expect.anything()] });
    expect(left).toBe(1);
    expect(firstParts(blocks, 1000)).toEqual({ shown: blocks, left: 0 });
  });
});
