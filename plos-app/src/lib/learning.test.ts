import { describe, expect, it } from "vitest";
import { alertsApply, daysWithin } from "./learning";

describe("daysWithin", () => {
  it("returns days left only from today up to the window", () => {
    expect(daysWithin(null, "2026-12-12", 14)).toBeNull();
    expect(daysWithin("2026-12-11", "2026-12-12", 14)).toBeNull();
    expect(daysWithin("2026-12-12", "2026-12-12", 14)).toBe(0);
    expect(daysWithin("2026-12-26", "2026-12-12", 14)).toBe(14);
    expect(daysWithin("2026-12-27", "2026-12-12", 14)).toBeNull();
  });
});

describe("alertsApply", () => {
  it("covers active and paused items that aren't archived", () => {
    expect(alertsApply("ACTIVE", false)).toBe(true);
    expect(alertsApply("PAUSED", false)).toBe(true);
    expect(alertsApply("COMPLETED", false)).toBe(false);
    expect(alertsApply("DROPPED", false)).toBe(false);
    expect(alertsApply("ACTIVE", true)).toBe(false);
  });
});
