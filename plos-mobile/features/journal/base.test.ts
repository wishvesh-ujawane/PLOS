import { describe, expect, it } from "vitest";
import { baseStep, sameContent } from "./base";

const V1 = "2026-12-18T10:00:00.000Z";
const V2 = "2026-12-18T11:00:00.000Z";

describe("a document's base version (D-02)", () => {
  it("keeps the old version while something is unsent, so a web edit is never overwritten", () => {
    expect(baseStep({ base: V1, server: V2, unsent: true, same: false })).toBe("keep");
  });

  it("shows a newer version when nothing is unsent, and only moves on for its own save", () => {
    expect(baseStep({ base: V1, server: V2, unsent: false, same: false })).toBe("adopt");
    expect(baseStep({ base: null, server: V1, unsent: false, same: false })).toBe("adopt");
    expect(baseStep({ base: V1, server: V2, unsent: false, same: true })).toBe("rebase");
  });

  it("ignores a late or missing answer", () => {
    expect(baseStep({ base: V2, server: V1, unsent: false, same: false })).toBe("keep");
    expect(baseStep({ base: V1, server: null, unsent: false, same: false })).toBe("keep");
  });

  it("compares content whatever the key order", () => {
    expect(
      sameContent(
        { type: "doc", content: [{ a: 1, b: 2 }] },
        { content: [{ b: 2, a: 1 }], type: "doc" },
      ),
    ).toBe(true);
    expect(sameContent({ a: 1 }, { a: 2 })).toBe(false);
  });
});
