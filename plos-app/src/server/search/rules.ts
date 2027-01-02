import "server-only";
import { plainPreview } from "@/lib/note-format";
import type { SearchResult } from "@/lib/validations/search";
import { excerptAround } from "@/server/ai/search";

/** Pure rules for universal search (API §7.6a). */
export const RESULTS_PER_TYPE = 5;
const EXCERPT_MAX = 120;
const TITLE_MAX = 80;

type SearchHit = Pick<SearchResult, "id" | "title" | "excerpt" | "href"> &
  Partial<Pick<SearchResult, "pillarKey" | "mark">>;

export interface SearchSource {
  type: string;
  /** The heading its results are listed under. */
  group: string;
  find: (userId: string, words: string[]) => Promise<SearchHit[]>;
}

/**
 * Asks the sources in two groups, one after the other, so one search doesn't
 * take every database connection. A source that fails is reported and left out
 * (`partial`); only when every one fails does the search fail.
 */
export async function runSources(
  sources: SearchSource[],
  userId: string,
  words: string[],
  onFailure: (type: string, error: unknown) => void,
): Promise<{ results: SearchResult[]; partial: boolean }> {
  const half = Math.ceil(sources.length / 2);
  const results: SearchResult[] = [];
  const failures: unknown[] = [];
  for (const batch of [sources.slice(0, half), sources.slice(half)]) {
    const outcomes = await Promise.allSettled(
      batch.map(async (source) => (await source.find(userId, words)).slice(0, RESULTS_PER_TYPE)),
    );
    outcomes.forEach((outcome, index) => {
      const { type, group } = batch[index]!;
      if (outcome.status === "rejected") {
        failures.push(outcome.reason);
        onFailure(type, outcome.reason);
        return;
      }
      for (const { pillarKey = null, mark = null, ...hit } of outcome.value) {
        results.push({ type, group, ...hit, pillarKey, mark });
      }
    });
  }
  if (failures.length > 0 && failures.length === sources.length) throw failures[0];
  return { results, partial: failures.length > 0 };
}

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
