import { describe, expect, it } from "vitest";
import { formatJson, isFormatted, parseInline, parseNote, plainPreview } from "./note-format";

describe("formatJson", () => {
  it("lays out objects and arrays only", () => {
    expect(formatJson('{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(formatJson("42")).toBeNull();
    expect(formatJson("{not json")).toBeNull();
  });
});

describe("parseNote", () => {
  it("reads headings, check lists, quotes, code and paragraphs", () => {
    const blocks = parseNote(
      "# Trip\n\n- [x] Tent\n  - [ ] Pegs\n> said\n```\na  b\n```\none\ntwo",
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "list", "quote", "pre", "p"]);
    expect(blocks[1]).toMatchObject({
      items: [
        { depth: 0, checked: true },
        { depth: 1, checked: false },
      ],
    });
    expect(blocks[3]).toEqual({ type: "pre", text: "a  b" });
    expect(blocks[4]).toMatchObject({ lines: [[{ text: "one" }], [{ text: "two" }]] });
  });

  it("leaves plain text unformatted", () => {
    expect(isFormatted(parseNote("call mum\nsnake_case_name 2 * 3"))).toBe(false);
  });
});

describe("parseInline", () => {
  it("marks bold, code and web links, and nothing else as a link", () => {
    expect(parseInline("**big** `x` [site](https://example.test)").map((p) => p.type)).toEqual([
      "bold",
      "text",
      "code",
      "text",
      "link",
    ]);
    expect(parseInline("[bad](javascript:alert(1))").every((p) => p.type === "text")).toBe(true);
  });

  it("stays quick on a long hostile line", () => {
    const start = performance.now();
    parseInline("[".repeat(100_000) + "**a".repeat(20_000));
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});

describe("plainPreview", () => {
  it("drops the marks", () => {
    expect(plainPreview("## Plan\n- [ ] **Tent** [map](https://example.test)")).toBe(
      "Plan\nTent map",
    );
  });
});
