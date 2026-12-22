import { describe, expect, it } from "vitest";
import { dueGroup, isOverdue, nextRepeatDate, repeatDayOf } from "./tasks";

describe("nextRepeatDate", () => {
  it("is null for tasks that don't repeat", () => {
    expect(nextRepeatDate("NONE", "2026-12-08", "2026-12-08")).toBeNull();
  });

  it("steps from the task's own date", () => {
    expect(nextRepeatDate("DAILY", "2026-12-08", "2026-12-08")).toBe("2026-12-09");
    expect(nextRepeatDate("WEEKLY", "2026-12-08", "2026-12-08")).toBe("2026-12-15");
    expect(nextRepeatDate("MONTHLY", "2026-12-10", "2026-12-08")).toBe("2027-01-10");
    expect(nextRepeatDate("YEARLY", "2026-12-10", "2026-12-08")).toBe("2027-12-10");
  });

  it("clamps month ends and 29 Feb", () => {
    expect(nextRepeatDate("MONTHLY", "2027-01-31", "2027-01-31")).toBe("2027-02-28");
    expect(nextRepeatDate("YEARLY", "2028-02-29", "2028-02-29")).toBe("2029-02-28");
  });

  it("keeps the original day after a short month (31 Jan → 28 Feb → 31 Mar)", () => {
    expect(nextRepeatDate("MONTHLY", "2027-01-31", "2027-01-31", 31)).toBe("2027-02-28");
    expect(nextRepeatDate("MONTHLY", "2027-02-28", "2027-02-28", 31)).toBe("2027-03-31");
    expect(nextRepeatDate("MONTHLY", "2027-03-31", "2027-03-31", 31)).toBe("2027-04-30");
    expect(nextRepeatDate("YEARLY", "2031-02-28", "2031-02-28", 29)).toBe("2032-02-29");
    // Finished late: the skipped months don't pull the day down either.
    expect(nextRepeatDate("MONTHLY", "2027-01-31", "2027-03-05")).toBe("2027-03-31");
  });

  it("only monthly and yearly tasks have a repeat day", () => {
    expect(repeatDayOf("MONTHLY", "2027-01-31")).toBe(31);
    expect(repeatDayOf("YEARLY", "2027-02-08")).toBe(8);
    expect(repeatDayOf("WEEKLY", "2027-01-31")).toBeNull();
    expect(repeatDayOf("MONTHLY", null)).toBeNull();
  });

  it("never creates a repeat that is already overdue", () => {
    expect(nextRepeatDate("DAILY", "2026-12-01", "2026-12-08")).toBe("2026-12-09");
    expect(nextRepeatDate("WEEKLY", "2026-11-01", "2026-12-08")).toBe("2026-12-13");
  });

  it("uses the completion day when the task had no date", () => {
    expect(nextRepeatDate("WEEKLY", null, "2026-12-08")).toBe("2026-12-15");
  });
});

describe("due grouping", () => {
  const today = "2026-12-08";

  it("marks only open tasks with a past due date as overdue", () => {
    expect(isOverdue("2026-12-07", false, today)).toBe(true);
    expect(isOverdue("2026-12-07", true, today)).toBe(false);
    expect(isOverdue("2026-12-08", false, today)).toBe(false);
    expect(isOverdue(null, false, today)).toBe(false);
  });

  it("buckets by due date, then by the planned day", () => {
    expect(dueGroup("2026-12-01", null, today)).toBe("OVERDUE");
    expect(dueGroup("2026-12-08", null, today)).toBe("TODAY");
    expect(dueGroup(null, "2026-12-08", today)).toBe("TODAY");
    expect(dueGroup(null, "2026-12-05", today)).toBe("NO_DATE");
    expect(dueGroup("2026-12-09", null, today)).toBe("TOMORROW");
    expect(dueGroup("2026-12-14", null, today)).toBe("THIS_WEEK");
    expect(dueGroup("2026-12-15", null, today)).toBe("LATER");
    expect(dueGroup(null, null, today)).toBe("NO_DATE");
  });
});
