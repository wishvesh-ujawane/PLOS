import { z } from "zod";
import type { KeyValue } from "~/lib/store/database";
import { cleanQuery, isSearchable } from "./results";

/**
 * The last five searches (PRD FR-SRC-03), in the encrypted database's `meta`
 * table: erased with everything else on sign-out. Never logged.
 */
const KEY = "recentSearches";
export const RECENT_MAX = 5;

const savedSchema = z.array(z.string());

/** Newest first; searching the same words again moves them to the top. */
export function withRecent(list: readonly string[], text: string): string[] {
  const query = cleanQuery(text);
  if (!isSearchable(query)) return [...list];
  const same = (other: string) => other.toLowerCase() === query.toLowerCase();
  return [query, ...list.filter((other) => !same(other))].slice(0, RECENT_MAX);
}

function parse(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const saved = savedSchema.safeParse(JSON.parse(raw));
    return saved.success ? saved.data.slice(0, RECENT_MAX) : [];
  } catch {
    // Unreadable: start a new list.
    return [];
  }
}

export function recentStore(meta: KeyValue) {
  const read = async () => parse(await meta.get(KEY));
  return {
    read,
    async add(text: string): Promise<string[]> {
      const next = withRecent(await read(), text);
      await meta.set(KEY, JSON.stringify(next));
      return next;
    },
    clear: () => meta.remove(KEY),
  };
}
