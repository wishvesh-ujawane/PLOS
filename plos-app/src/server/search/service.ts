import "server-only";
import { logger } from "@/lib/logger";
import type { SearchResult } from "@/lib/validations/search";
import { searchWords } from "@/server/ai/search";
import { runSources } from "./rules";
import { SOURCES } from "./sources";

/**
 * Universal search (FR-SRC-01/02; API §7.6a, ADL #60): Postgres text matching
 * over the owner's records, newest first, a few per kind. Read-only.
 */
export async function search(
  userId: string,
  query: string,
): Promise<{ results: SearchResult[]; partial: boolean }> {
  const words = searchWords(query);
  if (words.length === 0) return { results: [], partial: false };
  return runSources(SOURCES, userId, words, (type, error) =>
    // The kind and the error's name only: messages can contain data values.
    logger.error("search_source_failed", {
      feature: type,
      outcome: error instanceof Error ? error.name : typeof error,
    }),
  );
}
