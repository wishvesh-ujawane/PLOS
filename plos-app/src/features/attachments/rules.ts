import {
  ATTACHMENT_NAME_MAX,
  ATTACHMENT_TYPES,
  attachmentProblem,
  IMAGE_TYPES,
} from "@/lib/validations/attachment";
import { INBOX_PREVIEW_LENGTH } from "@/lib/validations/inbox";

/** What the web does with a chosen file before it is uploaded (B-02). Pure; unit-tested. */
export const ACCEPT = ATTACHMENT_TYPES.join(",");
export const MAX_SIDE = 2400;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const isPicture = (type: string) => (IMAGE_TYPES as readonly string[]).includes(type);

/**
 * Why a chosen file can't be used, or null. A picture's size is checked only after it
 * has been made smaller; everything else as it is.
 */
export function chosenProblem(file: { name: string; type: string; size: number }): string | null {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) {
    return "Use JPEG, PNG or WebP.";
  }
  if (file.size === 0) return "This file is empty.";
  return attachmentProblem(file.type, isPicture(file.type) ? 0 : file.size)?.message ?? null;
}

/** The size a picture is drawn at: the longest side at most `max`, never larger than it was. */
export function fitWithin(width: number, height: number, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * A screenshot or drawing can grow as a JPEG and lose its sharp text, so a PNG or WebP
 * that did is also tried as a PNG. Both are redrawn, so neither keeps any metadata.
 */
export function triesPng(sourceType: string, sourceBytes: number, jpegBytes: number): boolean {
  return sourceType !== "image/jpeg" && jpegBytes > sourceBytes;
}

const wholeCharacters = (text: string, length: number) =>
  text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

/** The file's own name with the extension of what is uploaded, within the server's limit. */
export function fileName(name: string, type: string): string {
  const extension = EXTENSIONS[type] ?? "";
  const base =
    name
      // The server refuses control characters.
      .replace(/[\u0000-\u001f]/g, "")
      .trim()
      .replace(/\.[a-z0-9]{1,5}$/i, "")
      .trim() || "File";
  return `${wholeCharacters(base, ATTACHMENT_NAME_MAX - extension.length - 1)}.${extension}`;
}

/** A capture with files and no text is saved with their names as its text. */
export function captureText(text: string, names: string[]): string {
  return text.trim() ? text : wholeCharacters(names.join(", "), INBOX_PREVIEW_LENGTH);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const fileCountText = (count: number) => (count === 1 ? "1 file" : `${count} files`);
