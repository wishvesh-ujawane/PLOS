import { describe, expect, it } from "vitest";
import { nextOccurrence, reachOutStatus } from "./relations";

describe("nextOccurrence", () => {
  it("returns this year's date when it hasn't passed, including today", () => {
    expect(nextOccurrence("1990-12-20", true, "2026-12-07")).toBe("2026-12-20");
    expect(nextOccurrence("1990-12-07", true, "2026-12-07")).toBe("2026-12-07");
  });

  it("rolls to next year once the day has passed", () => {
    expect(nextOccurrence("1990-03-15", true, "2026-12-07")).toBe("2027-03-15");
    expect(nextOccurrence("1990-12-31", true, "2026-12-31")).toBe("2026-12-31");
    expect(nextOccurrence("1990-01-01", true, "2026-12-31")).toBe("2027-01-01");
  });

  it("moves 29 Feb to 28 Feb in non-leap years and keeps it in leap years", () => {
    expect(nextOccurrence("2000-02-29", true, "2026-12-07")).toBe("2027-02-28");
    expect(nextOccurrence("2000-02-29", true, "2027-03-01")).toBe("2028-02-29");
    expect(nextOccurrence("2000-02-29", true, "2028-02-29")).toBe("2028-02-29");
    expect(nextOccurrence("2000-02-29", true, "2100-01-10")).toBe("2100-02-28");
  });

  it("never occurs before the first year of a yearly date", () => {
    expect(nextOccurrence("2028-05-01", true, "2026-12-07")).toBe("2028-05-01");
  });

  it("one-off dates occur once and then never again", () => {
    expect(nextOccurrence("2026-12-24", false, "2026-12-07")).toBe("2026-12-24");
    expect(nextOccurrence("2026-12-06", false, "2026-12-07")).toBeNull();
  });
});

describe("reachOutStatus", () => {
  const person = { contactEveryDays: 7, archived: false, addedOn: "2026-11-01" };

  it("is due when the days since the last contact reach the target", () => {
    expect(reachOutStatus(person, "2026-11-30", "2026-12-07")).toEqual({
      daysSince: 7,
      dueToReachOut: true,
    });
    expect(reachOutStatus(person, "2026-12-01", "2026-12-07").dueToReachOut).toBe(false);
  });

  it("counts from the day the person was added when there's no contact yet", () => {
    expect(reachOutStatus(person, null, "2026-12-07")).toEqual({
      daysSince: 36,
      dueToReachOut: true,
    });
  });

  it("is never due without a target or when archived", () => {
    expect(
      reachOutStatus({ ...person, contactEveryDays: null }, null, "2026-12-07").dueToReachOut,
    ).toBe(false);
    expect(reachOutStatus({ ...person, archived: true }, null, "2026-12-07").dueToReachOut).toBe(
      false,
    );
  });
});
