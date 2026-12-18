import { formatDay } from "@/lib/dates";
import type { TiptapDoc } from "@/lib/tiptap";
import { queueAction } from "~/lib/sync/registry";
import type { DailyEntryFields } from "./schemas";

/**
 * The daily check-in and the journal work offline (PRD FR-MOB-04). Both are
 * autosaved documents: saves follow each other and a conflict offers Keep
 * mine (ARCHITECTURE §19.5). The Board's One Thing saves through the same
 * action, so its tick merges with an unsent check-in.
 */
export const saveDailyEntry = queueAction<{
  date: string;
  fields: DailyEntryFields;
  expectedUpdatedAt: string | null;
}>("dailyEntry.save", {
  document: true,
  build: ({ date, fields, expectedUpdatedAt }) => ({
    method: "PUT",
    path: `/api/daily-entries/${date}`,
    body: { ...fields, ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) },
    label: `Daily check-in for ${formatDay(date)}`,
  }),
});

export const saveJournal = queueAction<{
  date: string;
  contentJson: TiptapDoc;
  expectedUpdatedAt: string | null;
}>("journal.save", {
  document: true,
  build: ({ date, contentJson, expectedUpdatedAt }) => ({
    method: "PUT",
    path: `/api/journal/${date}`,
    body: { contentJson, ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) },
    label: `Journal for ${formatDay(date)}`,
  }),
});
