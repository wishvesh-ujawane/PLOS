import { z } from "zod";
import { SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH, type SearchResult } from "@/lib/validations/search";
import type { ApiClient } from "~/lib/api/client";

/** Universal search on the phone (PRD FR-SRC-03, API §7.6a). Pure apart from the request. */

export const SEARCH_KEY = ["search"] as const;

/** `type` and `pillarKey` stay plain strings, so a kind added later never breaks this app. */
export type Found = Omit<SearchResult, "type" | "pillarKey"> & {
  type: string;
  pillarKey: string | null;
};

const foundSchema: z.ZodType<Found> = z.object({
  type: z.string(),
  id: z.string(),
  title: z.string(),
  excerpt: z.string().nullable(),
  href: z.string(),
  pillarKey: z.string().nullable(),
  group: z.string(),
  mark: z.string().nullable(),
});

export interface SearchAnswer {
  results: Found[];
  /** Some kind couldn't be searched; the others are here. */
  partial: boolean;
}

export function cleanQuery(text: string): string {
  return text.trim().slice(0, SEARCH_MAX_LENGTH);
}

export function isSearchable(text: string): boolean {
  return text.length >= SEARCH_MIN_LENGTH;
}

/**
 * The request for `asked`. The signal cancels it when a newer search takes its
 * place. Nothing is kept once it's no longer on screen, so neither what was
 * typed nor an old answer stays in the saved copy.
 */
export function searchOptions(api: ApiClient, asked: string) {
  return {
    queryKey: [...SEARCH_KEY, asked],
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<SearchAnswer> => {
      const { data, meta } = await api.request(`/api/search?${new URLSearchParams({ q: asked })}`, {
        schema: z.array(foundSchema),
        signal,
      });
      return { results: data, partial: meta?.partial === true };
    },
  };
}

export interface KindGroup {
  type: string;
  label: string;
  items: Found[];
}

/** One group per kind, in the server's order and under its headings, as on the web. */
export function groupByKind(results: readonly Found[]): KindGroup[] {
  const groups = new Map<string, KindGroup>();
  for (const result of results) {
    const group = groups.get(result.type);
    if (group) group.items.push(result);
    else {
      groups.set(result.type, {
        type: result.type,
        label: result.group,
        items: [result],
      });
    }
  }
  return [...groups.values()];
}

export type SearchView =
  | { status: "offline" }
  /** Fewer than two characters typed. */
  | { status: "idle" }
  | { status: "searching" }
  | { status: "failed" }
  | { status: "done"; groups: KindGroup[]; count: number; partial: boolean };

/** What the screen shows. An answer to anything but what is typed now is never shown. */
export function searchView({
  typed,
  asked,
  online,
  answer,
  failed,
}: {
  typed: string;
  /** What the last request asked for; behind `typed` during the pause. */
  asked: string;
  online: boolean;
  answer: SearchAnswer | undefined;
  failed: boolean;
}): SearchView {
  if (!online) return { status: "offline" };
  if (!isSearchable(typed)) return { status: "idle" };
  if (typed !== asked) return { status: "searching" };
  if (answer) {
    return {
      status: "done",
      groups: groupByKind(answer.results),
      count: answer.results.length,
      partial: answer.partial,
    };
  }
  return { status: failed ? "failed" : "searching" };
}

/** The "Go to" and "Create" entries that fit what is typed (all of them before two letters). */
export function matchingLabels<T extends { label: string }>(
  items: readonly T[],
  typed: string,
): T[] {
  if (!isSearchable(typed)) return [...items];
  const wanted = typed.toLowerCase();
  return items.filter((item) => item.label.toLowerCase().includes(wanted));
}
