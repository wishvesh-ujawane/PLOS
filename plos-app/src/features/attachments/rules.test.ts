import { describe, expect, it } from "vitest";
import { MAX_ATTACHMENT_BYTES } from "@/lib/validations/attachment";
import { captureText, chosenProblem, fileName, fitWithin, formatSize, triesPng } from "./rules";

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("chosenProblem", () => {
  it("takes a picture of any size, because it is made smaller before it is sized", () => {
    expect(chosenProblem(file("photo.jpg", "image/jpeg", 9 * 1024 * 1024))).toBeNull();
  });

  it("refuses a PDF over 10 MB and other types, in the server's words", () => {
    expect(chosenProblem(file("scan.pdf", "application/pdf", MAX_ATTACHMENT_BYTES))).toBeNull();
    expect(chosenProblem(file("scan.pdf", "application/pdf", MAX_ATTACHMENT_BYTES + 1))).toBe(
      "Use a PDF of 10 MB or less.",
    );
    expect(chosenProblem(file("movie.gif", "image/gif"))).toBe(
      "Use a JPEG, PNG or WebP picture, or a PDF.",
    );
    expect(chosenProblem(file("notes", ""))).toBe("Use a JPEG, PNG or WebP picture, or a PDF.");
  });

  it("says what to use instead of HEIC, also when the browser doesn't name the type", () => {
    expect(chosenProblem(file("IMG_1.heic", "image/heic"))).toBe("Use JPEG, PNG or WebP.");
    expect(chosenProblem(file("IMG_1.HEIF", ""))).toBe("Use JPEG, PNG or WebP.");
  });

  it("refuses an empty file", () => {
    expect(chosenProblem(file("empty.pdf", "application/pdf", 0))).toBe("This file is empty.");
  });
});

describe("resizing", () => {
  it("brings the longest side to 2,400 px and keeps the shape", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1800, height: 2400 });
    expect(fitWithin(10000, 2)).toEqual({ width: 2400, height: 1 });
  });

  it("never makes a picture larger", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("tries a PNG only for a PNG or WebP that grew as a JPEG", () => {
    expect(triesPng("image/png", 100, 300)).toBe(true);
    expect(triesPng("image/webp", 100, 300)).toBe(true);
    expect(triesPng("image/png", 300, 100)).toBe(false);
    // A JPEG stays a JPEG, whatever redrawing did to its size.
    expect(triesPng("image/jpeg", 100, 300)).toBe(false);
  });
});

describe("fileName", () => {
  it("keeps the base and gives what is uploaded its extension", () => {
    expect(fileName("IMG_1.JPEG", "image/jpeg")).toBe("IMG_1.jpg");
    expect(fileName("screen shot.png", "image/jpeg")).toBe("screen shot.jpg");
    expect(fileName("Rent 12.2026 draft", "application/pdf")).toBe("Rent 12.2026 draft.pdf");
    expect(fileName(".jpg", "image/jpeg")).toBe("File.jpg");
    expect(fileName("a\u0000b.pdf", "application/pdf")).toBe("ab.pdf");
  });

  it("stays within 200 characters without cutting one in half", () => {
    const name = fileName(`${"a".repeat(195)}😀tail.pdf`, "application/pdf");
    expect(name).toBe(`${"a".repeat(195)}.pdf`);
    expect(fileName("b".repeat(300), "image/webp")).toHaveLength(200);
  });
});

describe("captureText", () => {
  it("keeps what was typed, and uses the files' names only when nothing was", () => {
    expect(captureText("Lease to sign", ["lease.pdf"])).toBe("Lease to sign");
    expect(captureText("  \n", ["lease.pdf", "photo.jpg"])).toBe("lease.pdf, photo.jpg");
  });

  it("stays short enough to be an ordinary item", () => {
    const names = Array.from({ length: 10 }, () => `${"n".repeat(196)}.pdf`);
    expect(captureText("", names)).toHaveLength(500);
  });
});

it("writes a size in KB or MB", () => {
  expect(formatSize(10)).toBe("1 KB");
  expect(formatSize(340 * 1024)).toBe("340 KB");
  expect(formatSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
});
