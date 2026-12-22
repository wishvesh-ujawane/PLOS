import { describe, expect, it } from "vitest";
import { csvPreviewSchema, importCounts } from "./schemas";

// Made-up counts: 4 of the 6 duplicates are the same transactions, 2 only look alike.
const counts = { rows: 20, new: 14, duplicate: 6, likelyDuplicate: 2, invalid: 0 };

describe("likely duplicates in an import (API §7.11)", () => {
  it("leaves them out unless the owner includes them", () => {
    expect(importCounts(counts, false)).toEqual({ likely: 2, alreadyIn: 4, adding: 14 });
    expect(importCounts(counts, true)).toEqual({ likely: 2, alreadyIn: 4, adding: 16 });
  });

  it("reads a preview without them, and with a negative total", () => {
    const preview = csvPreviewSchema.parse({
      id: "b1",
      source: "FINANCE_CLARITY_CSV",
      status: "PREVIEW",
      counts: { rows: 3, new: 2, duplicate: 1, invalid: 0 },
      invalidRows: [],
      unmappedSources: [],
      totals: { RECONCILIATION: "-250.00" },
      notices: [],
    });
    expect(importCounts(preview.counts, true)).toEqual({ likely: 0, alreadyIn: 1, adding: 2 });
  });
});
