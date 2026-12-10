import { describe, expect, it } from "vitest";
import { isNeutral } from "./ai";

describe("isNeutral (nudge text, FR-NOT-03)", () => {
  it.each([
    "Dining is close to its plan line this month. Have a look before the weekend.",
    "Two days without a check-in. A quick one takes a minute.",
    "Your streak is at risk; one short session keeps it going.",
  ])("accepts %j", (text) => {
    expect(isNeutral(text)).toBe(true);
  });

  it.each([
    "You've spent ₹4,500 on dining.",
    "Only Rs 2000 left in the budget.",
    "Savings are down 3 lakh.",
    "Budget 92% used.",
    "Your weight is 82 kg this week.",
    "You slept 5 hours of sleep on average.",
    "Resting heart rate hit 95 bpm.",
    "You have 5 overdue tasks.",
  ])("rejects %j", (text) => {
    expect(isNeutral(text)).toBe(false);
  });
});
