import { describe, expect, it } from "vitest";
import { averageOf, doseTimesOn, nextDueFrom, workoutStreak } from "./health";

describe("health rules (PRD §7.11)", () => {
  it("lists a medicine's times only on days it applies", () => {
    const med = {
      timesMin: [1200, 480],
      daysOfWeek: [1, 3, 5],
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      active: true,
    };
    expect(doseTimesOn(med, "2026-12-14")).toEqual([480, 1200]); // Monday
    expect(doseTimesOn(med, "2026-12-15")).toEqual([]); // Tuesday
    expect(doseTimesOn(med, "2027-01-04")).toEqual([]); // after the end date
    expect(doseTimesOn({ ...med, daysOfWeek: [] }, "2026-12-15")).toEqual([480, 1200]);
    expect(doseTimesOn({ ...med, active: false }, "2026-12-14")).toEqual([]);
  });

  it("counts the workout streak up to today, or yesterday while today is still open", () => {
    expect(workoutStreak(["2026-12-14", "2026-12-13", "2026-12-11"], "2026-12-14")).toBe(2);
    expect(workoutStreak(["2026-12-13", "2026-12-12"], "2026-12-14")).toBe(2);
    expect(workoutStreak(["2026-12-12"], "2026-12-14")).toBe(0);
  });

  it("works out the next checkup and averages", () => {
    expect(nextDueFrom("2026-06-30", 6)).toBe("2026-12-30");
    expect(nextDueFrom("2026-08-31", 6)).toBe("2027-02-28");
    expect(nextDueFrom(null, 6)).toBeNull();
    expect(averageOf([7, 8, 6.5])).toBe(7.2);
    expect(averageOf([])).toBeNull();
  });
});
