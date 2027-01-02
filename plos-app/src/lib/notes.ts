import { todayIst } from "@/lib/dates";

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

/**
 * A decision's review is due from its date on, until a review has answered that date
 * (FR-LIB-02): only a date after the last review brings it back.
 */
export function reviewDue(
  note: { reviewOn: string | null; reviewedAt: string | null },
  today: string,
): boolean {
  const { reviewOn, reviewedAt } = note;
  if (reviewOn === null || reviewOn > today) return false;
  return reviewedAt === null || todayIst(new Date(reviewedAt)) < reviewOn;
}

export const SAME_AGAIN = { YES: "Yes", NO: "No", PARTLY: "Partly" } as const;
export type SameAgain = keyof typeof SAME_AGAIN;

/** One review's "What happened?". */
export const OUTCOME_ENTRY_MAX = 10_000;
/** All reviews of one decision together. */
export const OUTCOME_MAX = 100_000;

export interface PastReview {
  /** The day it was reviewed, YYYY-MM-DD. */
  on: string;
  sameAgain: string;
  text: string;
}

// `notes.outcome` is one text: the newest review first, each starting with these two lines.
const HEADING = /^Reviewed (\d{4}-\d{2}-\d{2})\nSame again: (Yes|No|Partly)(?:\n|$)/;
// A lookahead, so `split` keeps each heading with its review (and captures nothing).
const BETWEEN = /\n\n(?=Reviewed \d{4}-\d{2}-\d{2}\nSame again: (?:Yes|No|Partly)(?:\n|$))/;

const entriesOf = (outcome: string | null) => (outcome ? outcome.split(BETWEEN) : []);

export function addReview(
  outcome: string | null,
  review: { on: string; sameAgain: SameAgain; text: string },
): string {
  const heading = `Reviewed ${review.on}\nSame again: ${SAME_AGAIN[review.sameAgain]}`;
  const entries = [`${heading}\n${review.text}`, ...entriesOf(outcome)];
  // The oldest make room, so a long history never stops a new review.
  while (entries.length > 1 && entries.join("\n\n").length > OUTCOME_MAX) entries.pop();
  return entries.join("\n\n");
}

/** Newest first. Text that isn't in this form is shown as it is, without a date. */
export function pastReviews(outcome: string | null): PastReview[] {
  return entriesOf(outcome).map((entry) => {
    const match = HEADING.exec(entry);
    return match
      ? { on: match[1]!, sameAgain: match[2]!, text: entry.slice(match[0].length) }
      : { on: "", sameAgain: "", text: entry };
  });
}

const LIBRARY_LINK = "/library?item=";
export const libraryLink = (id: string) => `${LIBRARY_LINK}${id}`;

/**
 * A reminder about a Library item carries its title, and the item may be "Don't use
 * with AI" (FR-LIB-05). AI features get these words instead, whatever the switch says.
 */
export const titleForAi = (title: string, linkUrl: string | null) =>
  linkUrl?.startsWith(LIBRARY_LINK) ? "A decision to look back on" : title;
