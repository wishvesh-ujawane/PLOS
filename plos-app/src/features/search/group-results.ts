import type { SearchResult } from "@/lib/validations/search";

/** How many of a kind show before "Show all" (DESIGN §7.4). */
export const SHOWN_PER_KIND = 3;

export interface ResultGroup {
  type: string;
  heading: string;
  results: SearchResult[];
}

/** Results under their kind, in the order the server sent them. */
export function groupResults(results: SearchResult[]): ResultGroup[] {
  const groups = new Map<string, ResultGroup>();
  for (const result of results) {
    const group = groups.get(result.type);
    if (group) group.results.push(result);
    else groups.set(result.type, { type: result.type, heading: result.group, results: [result] });
  }
  return [...groups.values()];
}
