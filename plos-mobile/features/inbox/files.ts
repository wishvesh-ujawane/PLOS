import {
  ATTACHMENT_NAME_MAX,
  attachmentProblem,
  MAX_FILES_PER_ITEM,
  type AttachmentType,
} from "@/lib/validations/attachment";

/** Rules for files chosen or shared on the phone (PRD FR-ATT-01..02, FR-MOB-11). Pure. */

/** A file as Android's share or picker describes it. */
export interface PickedFile {
  uri: string;
  name: string | null;
  mimeType: string | null;
  /** Null when the file can't be read. */
  size: number | null;
}

/** A file that may be uploaded. */
export interface CaptureFile {
  uri: string;
  name: string;
  type: AttachmentType;
  size: number;
}

export interface RefusedFile {
  uri: string;
  name: string;
  reason: string;
}

export const FILES_CONVERT_REASON = "An item with files can't be turned into a task or project.";

const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  heic: "image/heic",
  heif: "image/heif",
};

/** The stated type; apps that don't say get it from the name (the server checks the content). */
export function fileType(mimeType: string | null, name: string | null): string {
  const stated = (mimeType ?? "").toLowerCase().trim();
  if (stated && stated !== "application/octet-stream" && !stated.endsWith("/*")) return stated;
  const extension = /\.([a-z0-9]+)$/i.exec(name ?? "")?.[1]?.toLowerCase() ?? "";
  return EXTENSION_TYPES[extension] ?? (stated || "application/octet-stream");
}

/** The name the server will accept: never empty, at most 200 characters, its ending kept. */
export function fileName(name: string | null, type: string): string {
  const clean = (name ?? "").replaceAll("\u0000", "").trim();
  if (!clean) return type === "application/pdf" ? "Document.pdf" : "Picture";
  if (clean.length <= ATTACHMENT_NAME_MAX) return clean;
  const ending = /\.[a-z0-9]{1,8}$/i.exec(clean)?.[0] ?? "";
  // Never end on half of a two-unit character.
  const start = clean.slice(0, ATTACHMENT_NAME_MAX - ending.length).replace(/[\uD800-\uDBFF]$/, "");
  return `${start}${ending}`;
}

function refusal(type: string, size: number | null, full: boolean): string | null {
  const problem = attachmentProblem(type, size ?? 0);
  if (problem?.code === "UNSUPPORTED_MEDIA_TYPE") return problem.message;
  if (size === null) return "PLOS couldn't read this file. Try choosing it with Add file.";
  if (size === 0) return "This file is empty.";
  if (problem) return problem.message;
  return full ? `An item can hold ${MAX_FILES_PER_ITEM} files.` : null;
}

/**
 * Which files can be added to an item that has `already` of them, and why the others
 * can't, before anything is uploaded.
 */
export function checkFiles(
  picked: readonly PickedFile[],
  already: number,
): { files: CaptureFile[]; refused: RefusedFile[] } {
  const files: CaptureFile[] = [];
  const refused: RefusedFile[] = [];
  for (const one of picked) {
    const type = fileType(one.mimeType, one.name);
    const name = fileName(one.name, type);
    // Android's share copies two files of one name over each other: only one arrived.
    const twice = files.some((file) => file.uri === one.uri);
    const reason = twice
      ? "Another shared file has this name, so only one arrived. Add the other with Add file."
      : refusal(type, one.size, already + files.length >= MAX_FILES_PER_ITEM);
    if (reason) refused.push({ uri: one.uri, name, reason });
    else files.push({ uri: one.uri, name, type: type as AttachmentType, size: one.size as number });
  }
  return { files, refused };
}

export function sizeText(bytes: number): string {
  const megabyte = 1024 * 1024;
  if (bytes < megabyte) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / megabyte).toFixed(1)} MB`;
}

export function fileCountText(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}
