/** The Library's kinds (PRD FR-LIB-01). Safe for the browser. */
export const NOTE_KINDS = ["NOTE", "DECISION", "RESOURCE"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  NOTE: "Note",
  DECISION: "Decision",
  RESOURCE: "Resource",
};

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 100_000;
/** Lists carry this much of the text; one item has all of it. */
export const NOTE_PREVIEW_LENGTH = 300;

/** A decision's review is due from its date on (FR-LIB-02). */
export function reviewDue(reviewOn: string | null, today: string): boolean {
  return reviewOn !== null && reviewOn <= today;
}
