import type { SourceType } from "@/generated/prisma/client";

/** Where an AI proposal or memory came from, as a link inside PLOS (FR-MEM-03, FR-APR-01). */
const SOURCE_LINKS: Partial<Record<SourceType, string>> = {
  CHAT_MESSAGE: "/chat",
  JOURNAL: "/journal",
  DAILY_ENTRY: "/board",
  REVIEW: "/reviews",
  PROFILE_IMPORT: "/profile",
  IMPORT_BATCH: "/finance?tab=imports",
  LIFE_EVENT: "/profile",
};

export function sourceLink(type: SourceType, sourceId?: string | null): string | null {
  // Coach steps: the business they're for, or the health coach (no source row).
  if (type === "COACH") return sourceId ? `/businesses/${sourceId}` : "/health";
  if (type === "GOAL_PLAN") return "/goals";
  if (type === "ROUTINE") return "/settings/routine";
  if (type === "INBOX") return sourceId ? `/inbox?item=${sourceId}` : "/inbox";
  return SOURCE_LINKS[type] ?? null;
}
