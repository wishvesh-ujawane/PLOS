import { describe, expect, it } from "vitest";
import { linearScale, nearestIndex, niceTicks, splitAtPlan } from "./scale";

describe("splitAtPlan", () => {
  it("splits spending at the plan and draws nothing for refunds above spending", () => {
    expect(splitAtPlan(80, 100)).toEqual({ within: 80, over: 0 });
    expect(splitAtPlan(130, 100)).toEqual({ within: 100, over: 30 });
    expect(splitAtPlan(50, 0)).toEqual({ within: 0, over: 50 });
    expect(splitAtPlan(-25, 100)).toEqual({ within: 0, over: 0 });
  });
});

describe("chart scales", () => {
  it("maps a domain onto a range, including inverted ranges for SVG y", () => {
    const y = linearScale([0, 100], [200, 0]);
    expect(y(0)).toBe(200);
    expect(y(50)).toBe(100);
    expect(y(100)).toBe(0);
  });

  it("produces at most 5 round ticks that start at 0 and cover the data", () => {
    expect(niceTicks(0, 12_340)).toEqual({ ticks: [0, 5000, 10000, 15000], domain: [0, 15000] });
    for (const max of [7, 87, 999, 1_85_000, 12_00_00_000]) {
      const { ticks } = niceTicks(0, max);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
    }
  });

  it("handles negative values and flat data", () => {
    const negative = niceTicks(-2500, 4000);
    expect(negative.ticks).toContain(0);
    expect(negative.domain[0]).toBeLessThanOrEqual(-2500);
    expect(negative.domain[1]).toBeGreaterThanOrEqual(4000);
    expect(negative.ticks.length).toBeLessThanOrEqual(5);
    expect(niceTicks(0, 0).ticks.length).toBeGreaterThanOrEqual(2);
  });

  it("finds the nearest category to a pointer position", () => {
    expect(nearestIndex(48, [0, 40, 80, 120])).toBe(1);
    expect(nearestIndex(200, [0, 40, 80, 120])).toBe(3);
  });
});
