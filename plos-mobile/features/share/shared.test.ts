import { describe, expect, it } from "vitest";
import { capturedText, isCsv } from "./shared";

describe("sharing into PLOS (FR-MOB-11)", () => {
  it("captures shared text as it is, adding the page title to a bare link", () => {
    expect(capturedText({ text: "  Call the bank about the loan " })).toBe(
      "Call the bank about the loan",
    );
    expect(
      capturedText({ text: "https://example.test/a", meta: { title: "A made-up article" } }),
    ).toBe("A made-up article\nhttps://example.test/a");
    expect(
      capturedText({
        text: "A made-up article https://example.test/a",
        meta: { title: "A made-up article" },
      }),
    ).toBe("A made-up article https://example.test/a");
    expect(capturedText({ webUrl: "https://example.test/b" })).toBe("https://example.test/b");
    expect(capturedText({})).toBe("");
  });

  it("recognises CSV files by type or name", () => {
    expect(isCsv({ mimeType: "text/csv", fileName: "export" })).toBe(true);
    expect(isCsv({ mimeType: "text/comma-separated-values" })).toBe(true);
    expect(isCsv({ mimeType: "application/octet-stream", fileName: "Spending.CSV" })).toBe(true);
    expect(isCsv({ mimeType: "text/plain", fileName: "notes.txt" })).toBe(false);
  });
});
