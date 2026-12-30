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

export const SEARCH_TYPES = [
  "task",
  "project",
  "goal",
  "person",
  "business",
  "memory",
  "journal",
  "inbox",
  "note",
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export interface SearchResult {
  type: SearchType;
  id: string;
  title: string;
  excerpt: string | null;
  href: string;
  pillarKey: PillarKey | null;
}
