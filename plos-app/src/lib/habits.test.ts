import { describe, expect, it } from "vitest";
import { appliesOn, currentStreak, isoWeekday, streakBefore } from "./habits";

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
