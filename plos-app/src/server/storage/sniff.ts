import { IMAGE_TYPES, MAX_IMAGE_BYTES, type AttachmentType } from "@/lib/validations/attachment";

/**
 * File type from the first bytes (API §4: "the type is checked from the
 * content, not just the extension"). Pure; unit-tested.
 */
export { IMAGE_TYPES, MAX_IMAGE_BYTES };
export type ImageType = (typeof IMAGE_TYPES)[number];
/** Bytes needed to recognise every allowed type. */
export const SNIFF_BYTES = 12;

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const b = (i: number) => bytes[i];
  if (bytes.length >= 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b(i) === v)
  ) {
    return "image/png";
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** An image or a PDF. Visions use `sniffImageType`, so they never accept a PDF. */
export function sniffFileType(bytes: Uint8Array): AttachmentType | null {
  const isPdf = String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  return isPdf ? "application/pdf" : sniffImageType(bytes);
}
