import { describe, expect, it } from "vitest";
import { progressShare } from "./schemas";

describe("learning progress", () => {
  it("uses units when the item has them, else its percentage", () => {
    expect(progressShare({ progress: 10, totalUnits: 8, doneUnits: 2 })).toBe(0.25);
    expect(progressShare({ progress: 40, totalUnits: null, doneUnits: null })).toBe(0.4);
    expect(progressShare({ progress: 0, totalUnits: 4, doneUnits: 9 })).toBe(1);
  });
});
