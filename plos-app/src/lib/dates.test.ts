import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  diffDays,
  formatDay,
  formatMinutes,
  formatRelativeDay,
  formatTime,
  fromDbDate,
  isIsoDate,
  istDayRange,
  istMinutes,
  monthEnd,
  relativeDayInText,
  monthStart,
  toDbDate,
  todayIst,
  weekStart,
} from "./dates";

describe("todayIst", () => {
  it("rolls over at IST midnight, not UTC midnight", () => {
    expect(todayIst(new Date("2026-12-05T18:29:59.999Z"))).toBe("2026-12-05");
    expect(todayIst(new Date("2026-12-05T18:30:00.000Z"))).toBe("2026-12-06");
  });

  it("handles the IST new year before UTC", () => {
    expect(todayIst(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01-01");
  });
});

describe("istMinutes", () => {
  it("is minutes since IST midnight", () => {
    expect(istMinutes(new Date("2026-12-05T18:30:00Z"))).toBe(0);
    expect(istMinutes(new Date("2026-12-05T12:30:00Z"))).toBe(18 * 60);
    expect(istMinutes(new Date("2026-12-05T18:29:00Z"))).toBe(1439);
  });
});

describe("calendar maths", () => {
  it("validates real calendar days only", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("2026-1-01")).toBe(false);
    expect(() => addDays("2026-02-30", 1)).toThrow(RangeError);
  });

  it("adds and diffs days across month, year and leap-day boundaries", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(diffDays("2026-12-01", "2026-12-08")).toBe(7);
    expect(diffDays("2026-12-08", "2026-12-01")).toBe(-7);
  });

  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2027-01-02")).toBe("2026-12-28"); // across the year
  });

  it("finds month starts and ends, including February", () => {
    expect(monthStart("2026-12-15")).toBe("2026-12-01");
    expect(monthEnd("2026-12-15")).toBe("2026-12-31");
    expect(monthEnd("2028-02-10")).toBe("2028-02-29");
    expect(monthEnd("2026-02-10")).toBe("2026-02-28");
  });

  it("clamps month addition to the last day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2028-02-29", 12)).toBe("2029-02-28");
    expect(addMonths("2026-11-15", 2)).toBe("2027-01-15");
  });

  it("round-trips Prisma @db.Date values", () => {
    const db = toDbDate("2026-12-06");
    expect(db.toISOString()).toBe("2026-12-06T00:00:00.000Z");
    expect(fromDbDate(db)).toBe("2026-12-06");
  });

  it("builds the instant range for an IST day", () => {
    const { start, end } = istDayRange("2026-12-06");
    expect(start.toISOString()).toBe("2026-12-05T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-06T18:30:00.000Z");
  });
});

describe("display", () => {
  const today = "2026-12-06";

  it("formats days per DESIGN §4.3", () => {
    expect(formatDay("2026-12-06", { today })).toBe("6 Dec");
    expect(formatDay("2026-12-05", { today, weekday: true })).toBe("Sat, 5 Dec");
    expect(formatDay("2025-12-06", { today })).toBe("6 Dec 2025");
  });

  it("uses relative words within 7 days", () => {
    expect(formatRelativeDay("2026-12-06", today)).toBe("Today");
    expect(formatRelativeDay("2026-12-07", today)).toBe("Tomorrow");
    expect(formatRelativeDay("2026-12-05", today)).toBe("Yesterday");
    expect(formatRelativeDay("2026-12-09", today)).toBe("In 3 days");
    expect(formatRelativeDay("2026-12-04", today)).toBe("2 days ago");
    expect(formatRelativeDay("2026-12-14", today)).toBe("14 Dec");
  });

  it("relativeDayInText lowers the first word only", () => {
    expect(relativeDayInText("2026-12-06", today)).toBe("today");
    expect(relativeDayInText("2026-12-09", today)).toBe("in 3 days");
    expect(relativeDayInText("2026-12-14", today)).toBe("14 Dec");
  });

  it("formats 12-hour times", () => {
    expect(formatMinutes(0)).toBe("12:00 AM");
    expect(formatMinutes(390)).toBe("6:30 AM");
    expect(formatMinutes(720)).toBe("12:00 PM");
    expect(formatMinutes(1439)).toBe("11:59 PM");
    expect(formatMinutes(1440)).toBe("12:00 AM");
    expect(() => formatMinutes(1441)).toThrow(RangeError);
    expect(formatTime(new Date("2026-12-06T01:00:00Z"))).toBe("6:30 AM");
  });
});
