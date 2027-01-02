/** Pure rules for "Sort with AI" (API §7.6), shared with the server. The requests are passed in. */
import { BULK_DECIDE_MAX } from "@/lib/validations/approval";
import type { SortResult, Suggestion } from "@/lib/validations/inbox";

/** A longer note is sorted in parts, one AI call each. */
export const PART_MAX = 20_000;

/** The note cut into parts of at most `max` characters; joined, they are the note again. */
export function splitNote(text: string, max = PART_MAX): string[] {
  const parts: string[] = [];
  let start = 0;
  while (text.length - start > max) {
    const length = partLength(text.slice(start, start + max));
    parts.push(text.slice(start, start + length));
    start += length;
  }
  parts.push(text.slice(start));
  return parts;
}

/** Where to end a full part: after a blank line, else a line, else a space. */
function partLength(window: string): number {
  for (const boundary of [/\n[^\S\n]*\n/g, /\n/g, /\s/g]) {
    let end = 0;
    for (const match of window.matchAll(boundary)) end = match.index + match[0].length;
    // A break near the start would make a tiny part, and more AI calls.
    if (end > window.length / 2) return end;
  }
  // One unbroken run: cut it, but not between the two halves of an emoji.
  const last = window.charCodeAt(window.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? window.length - 1 : window.length;
}

interface Position {
  part: number;
  /** Unknown until the first answer. */
  parts: number | null;
  /** Some part's answer was full. */
  more: boolean;
}

export type SortRun =
  | ({ state: "SORTING" } & Position)
  | ({ state: "STOPPED"; error: unknown } & Position)
  | { state: "DONE"; found: number; more: boolean };

/**
 * Sorts part after part from `from`. Each answer is passed on as it arrives (the server has
 * saved it), and a failure stops at that part so it can be continued from there.
 */
export async function sortInParts(
  from: Position,
  request: (part: number) => Promise<SortResult>,
  found: (suggestions: Suggestion[]) => void,
  report: (run: SortRun) => void,
): Promise<void> {
  let { part, parts, more } = from;
  for (;;) {
    report({ state: "SORTING", part, parts, more });
    let answer: SortResult;
    try {
      answer = await request(part);
    } catch (error) {
      report({ state: "STOPPED", part, parts, more, error });
      return;
    }
    parts = answer.parts;
    more ||= answer.more;
    found(answer.suggestions);
    if (part >= parts) {
      report({ state: "DONE", found: answer.suggestions.length, more });
      return;
    }
    part += 1;
  }
}

/** FR-INB-06: what "Accept" takes, and what the owner reads first. */
export function splitForReview(waiting: Suggestion[]) {
  return {
    ready: waiting.filter((s) => !s.needsReview),
    review: waiting.filter((s) => s.needsReview),
  };
}

interface Decide {
  /** Approves up to `BULK_DECIDE_MAX` actions; one result each. */
  actions: (ids: string[]) => Promise<Array<{ ok: boolean }>>;
  /** Memories have no bulk endpoint (API §7.16). */
  memory: (id: string) => Promise<unknown>;
}

/** Accepts each suggestion; one failure (or failed group) doesn't stop the rest. */
export async function acceptSuggestions(ready: Suggestion[], decide: Decide) {
  const ids = ready.filter((s) => s.kind === "ACTION").map((s) => s.id);
  let failed = 0;
  for (let i = 0; i < ids.length; i += BULK_DECIDE_MAX) {
    const group = ids.slice(i, i + BULK_DECIDE_MAX);
    try {
      failed += (await decide.actions(group)).filter((r) => !r.ok).length;
    } catch {
      failed += group.length;
    }
  }
  for (const memory of ready.filter((s) => s.kind === "MEMORY")) {
    try {
      await decide.memory(memory.id);
    } catch {
      failed += 1;
    }
  }
  return { accepted: ready.length - failed, failed };
}
