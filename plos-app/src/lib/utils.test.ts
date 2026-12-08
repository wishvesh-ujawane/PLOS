import { describe, expect, it } from "vitest";
import {
  cn,
  addDaysIso,
  formatDate,
  istCurrentMonth,
  istMonthStart,
  istNextMonthStart,
  todayIsoIst,
} from "./utils";

describe("todayIsoIst", () => {
  it("returns the IST calendar date, not the UTC one, late in the UTC day", () => {
    // 20:00 UTC on 6 Dec = 01:30 IST on 7 Dec
    expect(todayIsoIst(new Date("2026-12-06T20:00:00Z"))).toBe("2026-12-07");
  });

  it("returns the same date when UTC and IST agree", () => {
    expect(todayIsoIst(new Date("2026-12-06T05:00:00Z"))).toBe("2026-12-06");
  });
});

describe("addDaysIso", () => {
  it("crosses month and year boundaries", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("handles leap years", () => {
    expect(addDaysIso("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("IST month boundaries", () => {
  it("starts the month at IST midnight", () => {
    expect(istMonthStart("2026-12").toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });

  it("rolls December over to January of the next year", () => {
    expect(istNextMonthStart("2026-12").toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });

  it("rejects malformed months", () => {
    expect(() => istMonthStart("2026-13")).toThrow();
    expect(() => istMonthStart("Dec 2026")).toThrow();
  });

  it("derives the current month from the IST date", () => {
    expect(istCurrentMonth(new Date("2026-11-30T19:00:00Z"))).toBe("2026-12");
  });
});

describe("formatDate", () => {
  it("uses ordinal days in IST", () => {
    expect(formatDate(new Date("2026-12-01T20:00:00Z"))).toBe("2nd December, 2026");
    expect(formatDate(new Date("2026-12-11T06:00:00Z"))).toBe("11th December, 2026");
  });
});

describe("cn", () => {
  it("keeps a text colour next to a type-scale size, and merges sizes with sizes", () => {
    expect(cn("bg-accent text-on-accent", "text-small")).toBe(
      "bg-accent text-on-accent text-small",
    );
    expect(cn("text-small", "text-body")).toBe("text-body");
    expect(cn("text-ink", "text-accent")).toBe("text-accent");
  });
});
