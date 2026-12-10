import { describe, expect, it } from "vitest";
import { describeWorkWeek, peakPeriod } from "./describe";

describe("describeWorkWeek", () => {
  it("groups consecutive days with the same type", () => {
    expect(
      describeWorkWeek({
        "1": "WFO",
        "2": "WFO",
        "3": "WFH",
        "4": "WFO",
        "5": "WFO",
        "6": "SATURDAY",
        "7": "SUNDAY",
      }),
    ).toBe(
      "Mon–Tue: work from office · Wed: work from home · Thu–Fri: work from office · Sat: Saturday · Sun: Sunday",
    );
  });
});

describe("peakPeriod", () => {
  it("names the part of the day only when it's clear", () => {
    expect(peakPeriod([9, 10])).toBeNull();
    expect(peakPeriod([9, 10, 11, 14, 20])).toBe("morning");
    expect(peakPeriod([9, 10, 14, 15, 19, 20, 23])).toBeNull();
    expect(peakPeriod([18, 19, 20, 21, 9])).toBe("evening");
  });
});
