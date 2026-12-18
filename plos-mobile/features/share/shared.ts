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

/** A CSV file, by its type or its name (apps label CSV exports differently). */
export function isCsv(file: { fileName?: string | null; mimeType?: string | null }): boolean {
  const type = (file.mimeType ?? "").toLowerCase();
  return (
    type.includes("csv") ||
    type.includes("comma-separated") ||
    (file.fileName ?? "").toLowerCase().endsWith(".csv")
  );
}
