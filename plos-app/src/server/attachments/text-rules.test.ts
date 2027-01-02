import { describe, expect, it } from "vitest";
import { MAX_FILE_TEXT } from "@/lib/validations/attachment";
import { cleanText, CUT_NOTE } from "./text-rules";

describe("cleanText", () => {
  it("keeps readable text with tidy lines", () => {
    expect(cleanText("  Rent\u0000 due \r\n\r\n\r\n\r\nपैसे\tपाठवले  \n")).toBe(
      "Rent due\n\nपैसे\tपाठवले",
    );
  });

  it("is null when nothing is left", () => {
    expect(cleanText(" \n\u0000\u0007 ")).toBeNull();
  });

  it("cuts long text with a note, never inside a character", () => {
    expect(cleanText("x".repeat(MAX_FILE_TEXT))).toHaveLength(MAX_FILE_TEXT);
    const cut = cleanText("😀".repeat(MAX_FILE_TEXT))!;
    expect(cut.length).toBeLessThanOrEqual(MAX_FILE_TEXT);
    expect(cut.endsWith(`😀${CUT_NOTE}`)).toBe(true);
    expect(cut.isWellFormed()).toBe(true);
  });
});
