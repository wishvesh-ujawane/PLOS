import { describe, expect, it } from "vitest";
import { appliesOn, currentStreak, isoWeekday, streakBefore, weekdaysLabel } from "./habits";

// Tue 8 Dec 2026.
const today = "2026-12-08";
const modes = {
  "1": "WFO",
  "2": "WFO",
  "3": "WFH",
  "4": "WFO",
  "5": "WFO",
  "6": "SATURDAY",
  "7": "SUNDAY",
};
const everyDay = () => true;

describe("work modes", () => {
  it("maps days to ISO weekdays", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
  });

  it("applies every day without work modes, else only on matching days", () => {
    expect(appliesOn([], "2026-12-13", modes)).toBe(true);
    expect(appliesOn(["WFO"], "2026-12-07", modes)).toBe(true);
    expect(appliesOn(["WFO"], "2026-12-09", modes)).toBe(false);
    expect(appliesOn(["SATURDAY", "SUNDAY"], "2026-12-12", modes)).toBe(true);
  });

  it("also keeps to the chosen weekdays (FR-HAB-02)", () => {
    // Mon 7 Dec (WFO), Wed 9 Dec (WFH), Sat 12 Dec.
    expect(appliesOn([], "2026-12-07", modes, [1, 3, 5])).toBe(true);
    expect(appliesOn([], "2026-12-12", modes, [1, 3, 5])).toBe(false);
    // Both rules hold: a Monday habit for office days skips a WFH Monday.
    expect(appliesOn(["WFH"], "2026-12-07", modes, [1])).toBe(false);
    expect(appliesOn(["WFH"], "2026-12-09", modes, [3])).toBe(true);
  });

  it("uses the work mode chosen for the day before the weekday's usual one", () => {
    // Mon 7 Dec is usually WFO; that day was switched to WFH.
    expect(appliesOn(["WFH"], "2026-12-07", modes, [], "WFH")).toBe(true);
    expect(appliesOn(["WFO"], "2026-12-07", modes, [], "WFH")).toBe(false);
    expect(appliesOn(["WFO"], "2026-12-07", modes, [], null)).toBe(true);
  });

  it("names the weekdays in plain words", () => {
    expect(weekdaysLabel([])).toBe("");
    expect(weekdaysLabel([1, 2, 3, 4, 5])).toBe("Weekdays");
    expect(weekdaysLabel([7, 6])).toBe("Weekends");
    expect(weekdaysLabel([5, 1, 3])).toBe("Mon, Wed, Fri");
  });
});

describe("streaks", () => {
  it("counts consecutive days ending yesterday, plus today once done", () => {
    const done = ["2026-12-05", "2026-12-06", "2026-12-07"];
    expect(streakBefore(done, today, everyDay)).toBe(3);
    expect(currentStreak(done, today, everyDay)).toBe(3);
    expect(currentStreak([...done, today], today, everyDay)).toBe(4);
  });

  it("a missed day breaks the streak", () => {
    expect(streakBefore(["2026-12-05", "2026-12-07"], today, everyDay)).toBe(1);
    expect(streakBefore([], today, everyDay)).toBe(0);
  });

  it("skips days the habit doesn't apply to", () => {
    const officeOnly = (day: string) => appliesOn(["WFO"], day, modes);
    // Thu 3, Fri 4, Mon 7 done; Sat/Sun and Wed (WFH) don't count against it.
    expect(streakBefore(["2026-12-03", "2026-12-04", "2026-12-07"], today, officeOnly)).toBe(3);
  });
});
