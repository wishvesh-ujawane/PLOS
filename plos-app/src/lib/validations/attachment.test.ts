import { describe, expect, it } from "vitest";
import { attachmentCreateSchema, attachmentProblem } from "./attachment";

const MB = 1024 * 1024;

describe("attachmentProblem (FR-ATT-02)", () => {
  it("allows pictures and PDFs to 10 MB", () => {
    expect(attachmentProblem("image/webp", 10 * MB)).toBeNull();
    expect(attachmentProblem("application/pdf", 10 * MB)).toBeNull();
    expect(attachmentProblem("image/png", 10 * MB + 1)).toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      message: expect.stringContaining("picture of 10 MB"),
    });
    expect(attachmentProblem("application/pdf", 10 * MB + 1)).toMatchObject({
      message: expect.stringContaining("10 MB"),
    });
  });

  it("refuses other types", () => {
    for (const type of ["image/heic", "image/gif", "text/html", ""]) {
      expect(attachmentProblem(type, 1)).toMatchObject({ code: "UNSUPPORTED_MEDIA_TYPE" });
    }
  });
});

describe("attachmentCreateSchema", () => {
  const file = { path: "u/files/x", name: " Rent agreement.pdf " };

  it("needs exactly one item and a name of at most 200 characters", () => {
    expect(attachmentCreateSchema.parse({ ...file, noteId: "n" }).name).toBe("Rent agreement.pdf");
    for (const bad of [
      file,
      { ...file, noteId: "n", inboxItemId: "i" },
      { ...file, noteId: "n", name: "  " },
      { ...file, noteId: "n", name: "a".repeat(201) },
    ]) {
      expect(attachmentCreateSchema.safeParse(bad).success).toBe(false);
    }
  });
});
