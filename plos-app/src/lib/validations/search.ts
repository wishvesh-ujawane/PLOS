import { z } from "zod";
import type { PillarKey } from "@/lib/pillars";

/** Universal search (API §7.6a). Unknown fields are rejected. */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;

export const searchQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(SEARCH_MIN_LENGTH, "Type at least 2 characters.")
      .max(SEARCH_MAX_LENGTH, "Keep it under 100 characters."),
  })
  .strict();

/**
 * One result. `type` is a plain string, so a kind added later never breaks a
 * reader; the kinds and their headings are listed in `server/search/sources.ts`.
 */
export interface SearchResult {
  type: string;
  id: string;
  title: string;
  excerpt: string | null;
  href: string;
  pillarKey: PillarKey | null;
  /** The heading it is listed under, e.g. "Tasks". */
  group: string;
  /** Why it is no longer current, e.g. "Done" or "Archived"; `null` when it is. */
  mark: string | null;
}
