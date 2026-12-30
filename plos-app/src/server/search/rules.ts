import "server-only";
import { plainPreview } from "@/lib/note-format";
import { excerptAround } from "@/server/ai/search";

/** Pure rules for universal search (API §7.6a). */
export const RESULTS_PER_TYPE = 5;
const EXCERPT_MAX = 120;
const TITLE_MAX = 80;

/** Every word must appear in at least one of the fields. */
export function matching<F extends string>(words: string[], fields: readonly F[]) {
  return words.map((word) => ({
    OR: fields.map(
      (field) =>
        ({ [field]: { contains: word, mode: "insensitive" as const } }) as Record<
          F,
          { contains: string; mode: "insensitive" }
        >,
    ),
  }));
}

/** A one-line title for records that have only a body. */
export function titleOf(text: string): string {
  const flat = plainPreview(text).replace(/\s+/g, " ").trim();
  return flat.length <= TITLE_MAX ? flat : `${flat.slice(0, TITLE_MAX - 1).trimEnd()}…`;
}

/** The part of the body around the match; `null` when there is no body. */
export function excerptOf(words: string[], ...parts: Array<string | null>): string | null {
  const text = parts.filter(Boolean).join(" ");
  return text.trim() ? excerptAround(text, words, EXCERPT_MAX) : null;
}

/**
 * The journal page shows a day's entry and its rich text together, so one day
 * is one result, newest first.
 */
export function mergeDays(rows: Array<{ day: string; text: string }>): Array<{
  day: string;
  text: string;
}> {
  const byDay = new Map<string, string[]>();
  for (const { day, text } of rows) byDay.set(day, [...(byDay.get(day) ?? []), text]);
  return [...byDay]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, RESULTS_PER_TYPE)
    .map(([day, texts]) => ({ day, text: texts.join(" ") }));
}
