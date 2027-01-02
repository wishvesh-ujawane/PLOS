import { describe, expect, it } from "vitest";
import { sniffFileType, sniffImageType } from "./sniff";

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe("sniffImageType", () => {
  it("recognises JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")))).toBe(
      "image/webp",
    );
  });

  it("rejects anything else, whatever the extension claimed", () => {
    expect(sniffImageType(bytes(...ascii("<svg ")))).toBeNull();
    expect(sniffImageType(bytes(...ascii("GIF89a")))).toBeNull();
    expect(sniffImageType(bytes())).toBeNull();
  });
});

describe("sniffFileType", () => {
  it("knows a PDF too, which a vision picture may not be", () => {
    const pdf = bytes(...ascii("%PDF-1.7\n"));
    expect(sniffFileType(pdf)).toBe("application/pdf");
    expect(sniffImageType(pdf)).toBeNull();
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff))).toBe("image/jpeg");
    // A Windows program, whatever its name says.
    expect(sniffFileType(bytes(...ascii("MZ"), 0x90, 0))).toBeNull();
    expect(sniffFileType(bytes(...ascii(" %PDF-")))).toBeNull();
  });
});
