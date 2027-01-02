import { describe, expect, it } from "vitest";
import { PDF_PAGE_LIMIT } from "@/lib/validations/attachment";
import { makePdf } from "../../../tests/support/pdf";
import { readPdfText } from "./pdf";

describe("readPdfText (FR-ATT-05)", () => {
  it("reads the text of each page", async () => {
    const read = await readPdfText(makePdf(["Rent (flat) due\nsecond line", "Deposit paid"]));
    expect(read?.partial).toBe(false);
    expect(read?.text).toContain("Rent (flat) due");
    expect(read?.text).toContain("second line");
    expect(read?.text).toContain("Deposit paid");
  });

  it("reads only the first 50 pages, and says so", async () => {
    const pages = Array.from({ length: PDF_PAGE_LIMIT + 1 }, (_, i) => `page-${i + 1} text`);
    const read = await readPdfText(makePdf(pages));
    expect(read?.partial).toBe(true);
    expect(read?.text).toContain("page-50 text");
    expect(read?.text).not.toContain("page-51 text");
    expect((await readPdfText(makePdf(pages.slice(0, PDF_PAGE_LIMIT))))?.partial).toBe(false);
  });

  it("finds nothing in a page without text", async () => {
    expect((await readPdfText(makePdf([""])))?.text.trim()).toBe("");
  });

  it("can't read a broken or locked file", async () => {
    const broken = new TextEncoder().encode("%PDF-1.4\n% made up and cut off");
    expect(await readPdfText(broken)).toBeNull();
    expect(await readPdfText(makePdf(["Secret text"], { locked: true }))).toBeNull();
  });

  it("gives up after the time limit", async () => {
    expect(await readPdfText(makePdf(["Slow"]), -1)).toBeNull();
  });
});
