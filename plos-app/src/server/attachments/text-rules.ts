import { MAX_FILE_TEXT } from "@/lib/validations/attachment";

/** Rules for the text read from a file (PRD FR-ATT-05, FR-ATT-06). Pure; unit-tested. */
export const CUT_NOTE = "\n\n[Cut here: the rest of the text wasn't kept.]";
/** A read that ended the function counts too, so a file isn't tried for ever. */
export const MAX_READ_TRIES = 3;

const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

/** Text as it is kept: readable characters only, no longer than the limit; null when empty. */
export function cleanText(raw: string): string | null {
  const text = raw
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= MAX_FILE_TEXT) return text || null;
  // Never end on half of a two-unit character.
  const kept = text.slice(0, MAX_FILE_TEXT - CUT_NOTE.length).replace(/[\uD800-\uDBFF]$/, "");
  return `${kept}${CUT_NOTE}`;
}
