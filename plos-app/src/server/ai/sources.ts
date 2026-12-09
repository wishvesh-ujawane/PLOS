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

export function sourceLink(type: SourceType): string | null {
  return SOURCE_LINKS[type] ?? null;
}
