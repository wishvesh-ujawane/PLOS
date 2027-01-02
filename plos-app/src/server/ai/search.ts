/**
 * Word search for the chat's read-only tools (ARCHITECTURE §9.9). Pure: a query
 * becomes a few words, and texts are ranked by how many of them they contain.
 */
const COMMON = new Set(
  "a about an and any are at be by did do does for from had has have he her his how i in is it its me my of on or our she that the their them they this to was we were what when where which who why will with you your".split(
    " ",
  ),
);
const MAX_WORDS = 8;

/**
 * A letter or digit with its marks: Hindi and Marathi vowel signs are marks, and
 * some of their spellings hold a zero-width joiner inside the word.
 */
const WORD = /[\p{L}\p{M}\p{N}]+(?:[\u200C\u200D][\p{L}\p{M}\p{N}]+)*/gu;

/** Lower-case words worth looking for; a plural also finds the singular. */
export function searchWords(query: string): string[] {
  const all = query.toLowerCase().match(WORD) ?? [];
  const useful = all.filter((w) => w.length > 1 && !COMMON.has(w));
  const words = (useful.length > 0 ? useful : all).map((w) =>
    w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w,
  );
  return [...new Set(words)].slice(0, MAX_WORDS);
}

export function countMatches(text: string, words: string[]): number {
  const lower = text.toLowerCase();
  return words.filter((w) => lower.includes(w)).length;
}

/** Items containing at least one word, most words first; ties keep their order. */
export function rankByWords<T>(items: T[], textOf: (item: T) => string, words: string[]): T[] {
  return items
    .map((item) => ({ item, hits: countMatches(textOf(item), words) }))
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .map((r) => r.item);
}

/** A short piece of `text` around the first matching word, cut at word edges. */
export function excerptAround(text: string, words: string[], max = 240): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const lower = flat.toLowerCase();
  const hits = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0);
  const first = hits.length > 0 ? Math.min(...hits) : 0;
  let start = Math.max(0, Math.min(first - Math.floor(max / 3), flat.length - max));
  if (start > 0) start = flat.indexOf(" ", start) + 1 || start;
  let end = Math.min(flat.length, start + max);
  if (end < flat.length) end = Math.max(flat.lastIndexOf(" ", end), start + 1);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}
