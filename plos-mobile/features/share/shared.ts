import {
  checkFiles,
  type CaptureFile,
  type PickedFile,
  type RefusedFile,
} from "~/features/inbox/files";

/**
 * What was shared into PLOS (PRD FR-MOB-11, DESIGN §17.7). Pure. Typed by the
 * fields used, so it's tested without the native module.
 */
export interface Shared {
  text?: string | null;
  webUrl?: string | null;
  meta?: { title?: string | undefined } | null;
}

/** The text for the Capture sheet: the shared text, with the page title when it's only a link. */
export function capturedText(shared: Shared): string {
  const text = (shared.text ?? shared.webUrl ?? "").trim();
  const title = shared.meta?.title?.trim();
  if (title && text && !text.includes(title)) return `${title}\n${text}`;
  return text || title || "";
}

export type SharedContent =
  | { kind: "text"; text: string }
  /** For the finance import. */
  | { kind: "csv"; file: PickedFile }
  /** Pictures and PDFs for the Capture sheet, and what was left out with the reason. */
  | { kind: "files"; files: CaptureFile[]; refused: RefusedFile[] }
  | { kind: "refused"; message: string };

const CSV_ALONE = "CSV files are imported on their own. Share it by itself.";

/**
 * Where a share goes. Pictures and PDFs open Capture; a CSV opens the import only when
 * nothing else in the share can be kept, so no file is silently left behind.
 */
export function sortShared(shared: Shared, files: readonly PickedFile[]): SharedContent | null {
  if (files.length === 0) {
    const text = capturedText(shared);
    return text ? { kind: "text", text } : null;
  }
  const named = (file: PickedFile) => ({ fileName: file.name, mimeType: file.mimeType });
  const csv = files.filter((file) => isCsv(named(file)));
  const checked = checkFiles(
    files.filter((file) => !isCsv(named(file))),
    0,
  );
  if (checked.files.length > 0) {
    const left = csv.map((file) => ({
      uri: file.uri,
      name: file.name ?? "CSV file",
      reason: CSV_ALONE,
    }));
    return { kind: "files", files: checked.files, refused: [...checked.refused, ...left] };
  }
  if (csv[0]) return { kind: "csv", file: csv[0] };
  const text = files.every((file) => file.mimeType?.startsWith("text/"));
  return {
    kind: "refused",
    message: text
      ? "PLOS imports CSV files. Share text or a link to capture it."
      : (checked.refused[0]?.reason ?? "PLOS couldn't read what was shared."),
  };
}

/** A CSV file, by its type or its name (apps label CSV exports differently). */
export function isCsv(file: { fileName?: string | null; mimeType?: string | null }): boolean {
  const type = (file.mimeType ?? "").toLowerCase();
  return (
    type.includes("csv") ||
    type.includes("comma-separated") ||
    (file.fileName ?? "").toLowerCase().endsWith(".csv")
  );
}
