import { describe, expect, it } from "vitest";
import { docToText, textToDoc } from "@/lib/tiptap";
import { documentCacheKey, isDocumentChange, mergeKeepingMine } from "./documents";

const JOURNAL = "/api/journal/2026-12-18";

describe("autosaved documents by path (ARCHITECTURE §19.5)", () => {
  it("knows the journal, the daily entry and the health check-in", () => {
    for (const path of [
      JOURNAL,
      "/api/daily-entries/2026-12-18",
      "/api/health/check-in/2026-12-18",
    ])
      expect(isDocumentChange({ method: "PUT", path })).toBe(true);
    expect(isDocumentChange({ method: "PATCH", path: "/api/tasks/t1" })).toBe(false);
    expect(documentCacheKey(JOURNAL)).toEqual(["journal", "doc", "2026-12-18"]);
    expect(documentCacheKey("/api/tasks/t1")).toBeNull();
  });

  it("keeps both texts when a journal changed in two places (D-03)", () => {
    const mine = { contentJson: textToDoc("Shared line\nWritten on the phone") };
    const web = { contentJson: textToDoc("Shared line\nWritten on the web"), updatedAt: "v2" };
    const merged = mergeKeepingMine(JOURNAL, mine, web) as typeof mine;
    expect(docToText(merged.contentJson)).toBe(
      "Written on the web\nShared line\nWritten on the phone",
    );
  });

  it("sends other documents, or a day that's gone, as they are", () => {
    const entry = { did: "Mine" };
    expect(mergeKeepingMine("/api/daily-entries/2026-12-18", entry, { did: "Web" })).toBe(entry);
    const mine = { contentJson: textToDoc("Mine") };
    expect(mergeKeepingMine(JOURNAL, mine, null)).toBe(mine);
  });
});
