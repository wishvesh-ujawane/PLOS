import { describe, expect, it } from "vitest";
import { goalStatus, healthProgress, manualProgress, valueProgress } from "./goals";

describe("valueProgress", () => {
  it("is current / target, clamped to 0–100", () => {
    expect(valueProgress(12, 3)).toBe(25);
    expect(valueProgress(10, 15)).toBe(100);
    expect(valueProgress(0, 5)).toBeNull();
    expect(valueProgress(null, 5)).toBeNull();
    expect(valueProgress(10, null)).toBeNull();
  });
});

describe("healthProgress", () => {
  it("is 0 until there is a starting value, even with a current one", () => {
    // Without the rule, 80 kg against a 70 kg target read as 100%.
    expect(healthProgress(70, null, 80)).toBe(0);
    expect(healthProgress(8, null, null)).toBe(0);
  });

  it("measures down from the start for a lower target, else current / target", () => {
    expect(healthProgress(75, 80, 77.5)).toBe(50);
    expect(healthProgress(75, 80, 82)).toBe(0);
    expect(healthProgress(8, 6, 7)).toBe(88);
    expect(healthProgress(8, 6, null)).toBeNull();
  });
});

describe("manualProgress", () => {
  it("counts down from the starting value to a lower target", () => {
    expect(manualProgress(70, 80, 80)).toBe(0);
    expect(manualProgress(70, 80, 75)).toBe(50);
    expect(manualProgress(70, 80, 68)).toBe(100);
    expect(manualProgress(70, 80, 85)).toBe(0);
    expect(manualProgress(0, 500, 125)).toBe(75);
    expect(manualProgress(70, 80, null)).toBeNull();
  });

  it("counts up as before without a start, or with one below the target", () => {
    expect(manualProgress(12, null, 3)).toBe(25);
    expect(manualProgress(12, 2, 3)).toBe(25);
    expect(manualProgress(null, 80, 75)).toBeNull();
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
