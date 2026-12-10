import { describe, expect, it } from "vitest";
import { goalStatus, valueProgress } from "./goals";

describe("valueProgress", () => {
  it("is current / target, clamped to 0–100", () => {
    expect(valueProgress(12, 3)).toBe(25);
    expect(valueProgress(10, 15)).toBe(100);
    expect(valueProgress(0, 5)).toBeNull();
    expect(valueProgress(null, 5)).toBeNull();
    expect(valueProgress(10, null)).toBeNull();
  });
});

describe("goalStatus", () => {
  // 100-day goal, 50 days in: 50% expected.
  const start = "2026-01-01";
  const target = "2026-04-11";
  const today = "2026-02-20";

  it("compares progress with the straight-line expectation", () => {
    expect(goalStatus(45, start, target, today)).toBe("ON_TRACK");
    expect(goalStatus(30, start, target, today)).toBe("AT_RISK");
    expect(goalStatus(20, start, target, today)).toBe("OFF_TRACK");
  });

  it("is off track after the target date and null without one or once complete", () => {
    expect(goalStatus(90, start, target, "2026-04-12")).toBe("OFF_TRACK");
    expect(goalStatus(10, start, null, today)).toBeNull();
    expect(goalStatus(100, start, target, today)).toBeNull();
  });
});
