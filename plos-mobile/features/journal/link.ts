import { isIsoDate } from "@/lib/dates";

/**
 * The day a link names (`/journal?item=2026-12-31`, a search result), when the
 * journal can show it: a real day that isn't after today. Pure.
 */
export function dayFromLink(item: unknown, today: string): string | null {
  return typeof item === "string" && isIsoDate(item) && item <= today ? item : null;
}
