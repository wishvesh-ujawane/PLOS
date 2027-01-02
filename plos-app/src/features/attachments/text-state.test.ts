import { describe, expect, it } from "vitest";
import { textNote } from "./text-state";

const note = (
  textStatus: "NONE" | "DONE" | "FAILED",
  { isPdf = true, hasText = false, textSource = null as "PDF" | "AI" | null, checking = true },
) => textNote({ textStatus, textSource, hasText }, isPdf, checking);

describe("textNote (DESIGN §8.34)", () => {
  it("says a PDF is being read, for a while", () => {
    expect(note("NONE", {})).toBe("Reading the text…");
    expect(note("NONE", { checking: false })).toContain("try again later");
    // A picture waits for the owner.
    expect(note("NONE", { isPdf: false })).toBeNull();
  });

  it("says why there is no text, and nothing when there is", () => {
    expect(note("FAILED", {})).toBe("Couldn't read this file.");
    expect(note("DONE", { textSource: "PDF" })).toBe("This PDF has no text to read.");
    expect(note("DONE", { isPdf: false, textSource: "AI" })).toBe("No text found in this picture.");
    expect(note("DONE", {})).toContain("removed");
    expect(note("DONE", { hasText: true, textSource: "PDF" })).toBeNull();
  });
});
