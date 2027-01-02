import type { Attachment } from "./upload";

/** What to say under a file about its text, or null when nothing needs saying. Pure. */
export function textNote(
  file: Pick<Attachment, "textStatus" | "textSource" | "hasText">,
  isPdf: boolean,
  stillChecking: boolean,
): string | null {
  if (file.textStatus === "FAILED") return "Couldn't read this file.";
  if (file.textStatus === "NONE") {
    if (!isPdf) return null;
    return stillChecking
      ? "Reading the text…"
      : "The text isn't read yet. PLOS will try again later.";
  }
  if (file.hasText) return null;
  if (file.textSource === null) return "You removed this file's text.";
  return isPdf ? "This PDF has no text to read." : "No text found in this picture.";
}
