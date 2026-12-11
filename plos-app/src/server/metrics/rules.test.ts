import { describe, expect, it } from "vitest";
import {
  businessKpisMetric,
  dayWeeks,
  dueCalendarWeeks,
  evaluationWindow,
  everyWeek,
  financeTotalsMetric,
  keyDateRemindersMetric,
  plannerDuplicatesMetric,
  ratioMetric,
  reimportMetric,
  reviewsMetric,
  weeksOutOfEight,
} from "./rules";

// Go-live on Thursday 10 Dec 2026: the 8 weeks run to Wednesday 3 Feb 2027.
const START = "2026-12-10";

describe("evaluationWindow", () => {
  it("counts weeks from the account's first day and ends after 56 days", () => {
    expect(evaluationWindow(START, START)).toMatchObject({ end: "2027-02-03", week: 1 });
    expect(evaluationWindow(START, "2026-12-17")).toMatchObject({ week: 2, finished: false });
    expect(evaluationWindow(START, "2027-02-03")).toMatchObject({ week: 8, finished: false });
    expect(evaluationWindow(START, "2027-02-04")).toMatchObject({ week: null, finished: true });
  });
});

describe("day-count weeks", () => {
  it("judges only finished weeks and shows the current one as 'so far'", () => {
    const w = evaluationWindow(START, "2026-12-19"); // day 3 of week 2
    const days = new Set([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-17",
      "2026-12-18",
    ]);
    const weeks = dayWeeks(w, days);
    expect(weeks).toEqual([
      { week: 1, start: "2026-12-10", value: 6, complete: true },
      { week: 2, start: "2026-12-17", value: 2, complete: false },
    ]);
    expect(everyWeek("board_days", weeks, 6)).toMatchObject({
      status: "ON_TARGET",
      value: 1,
      total: 1,
    });
    expect(everyWeek("checkins", weeks, 7).status).toBe("BELOW");
  });

  it("has no data before the first week ends", () => {
    const w = evaluationWindow(START, "2026-12-12");
    expect(everyWeek("board_days", dayWeeks(w, new Set()), 6).status).toBe("NO_DATA");
  });

  it("keeps 'six of eight weeks' on target until a third week is missed", () => {
    const week = (n: number, value: number) => ({ week: n, start: "", value, complete: true });
    const twoMissed = [week(1, 3), week(2, 1), week(3, 0), week(4, 4)];
    expect(weeksOutOfEight("workouts", twoMissed, 3, 6).status).toBe("ON_TARGET");
    expect(weeksOutOfEight("workouts", [...twoMissed, week(5, 2)], 3, 6).status).toBe("BELOW");
  });
});

describe("calendar weeks (reviews, business KPIs)", () => {
  it("uses the 8 weeks whose Sunday is in the window, once that Sunday has passed", () => {
    const final = evaluationWindow(START, "2027-03-01");
    const mondays = dueCalendarWeeks(final);
    expect(mondays).toHaveLength(8);
    expect(mondays[0]).toBe("2026-12-07");
    expect(mondays[7]).toBe("2027-01-25");
    // Sunday 13 Dec is today: its review isn't due yet.
    expect(dueCalendarWeeks(evaluationWindow(START, "2026-12-13"))).toEqual([]);
  });

  it("needs a final review and a KPI entry for every due week", () => {
    const w = evaluationWindow(START, "2026-12-22");
    expect(reviewsMetric(w, new Set(["2026-12-07"]))).toMatchObject({
      status: "BELOW",
      value: 1,
      total: 2,
    });
    const businesses = [
      { id: "a", createdOn: START },
      { id: "b", createdOn: "2026-12-16" }, // didn't exist in the first week
    ];
    const updated = new Set(["a:2026-12-07", "a:2026-12-14", "b:2026-12-14"]);
    expect(businessKpisMetric(w, businesses, updated)).toMatchObject({
      status: "ON_TARGET",
      value: 3,
      total: 3,
    });
  });
});

describe("key-date reminders", () => {
  const w = evaluationWindow(START, "2027-01-10");
  const birthday = {
    date: "1990-12-25",
    repeatsYearly: true,
    leadDays: [14, 7, 1],
    createdOn: START,
  };

  it("counts a date as reminded when a reminder went out on one of its lead days", () => {
    expect(keyDateRemindersMetric(w, [birthday], new Set(["2026-12-18"]))).toMatchObject({
      status: "ON_TARGET",
      value: 1,
      total: 1,
    });
    expect(keyDateRemindersMetric(w, [birthday], new Set(["2026-12-25"]))).toMatchObject({
      status: "BELOW",
      value: 0,
    });
  });

  it("skips dates added after their last lead day and dates still ahead", () => {
    const lateAdd = {
      ...birthday,
      date: "2026-12-12",
      repeatsYearly: false,
      createdOn: "2026-12-12",
    };
    const ahead = { ...birthday, date: "2026-01-20" };
    expect(keyDateRemindersMetric(w, [lateAdd, ahead], new Set()).status).toBe("NO_DATA");
  });
});

describe("finance and planner checks", () => {
  const w = evaluationWindow(START, "2026-12-20");

  it("allows ₹1 between the file's totals and the stored rows", () => {
    expect(
      financeTotalsMetric([{ fileTotal: ["100.00", "50.50"], storedTotal: "151.49" }]).status,
    ).toBe("ON_TARGET");
    expect(
      financeTotalsMetric([{ fileTotal: ["100.00", "50.50"], storedTotal: "149.00" }]),
    ).toMatchObject({ status: "BELOW", value: 1 });
  });

  it("flags a repeat import of the same file that still added rows", () => {
    const batch = (hash: string, appliedAt: string, newCount: number) => ({
      contentHash: hash,
      appliedOn: appliedAt.slice(0, 10),
      appliedAt,
      newCount,
    });
    const batches = [
      batch("x", "2026-12-11T05:00:00Z", 40),
      batch("x", "2026-12-12T05:00:00Z", 0),
      batch("x", "2026-12-12T06:00:00Z", 2),
    ];
    expect(reimportMetric(w, batches)).toMatchObject({ status: "BELOW", value: 1, total: 2 });
  });

  it("counts a planner snapshot identical to the one before it as a duplicate", () => {
    const snap = (hash: string, createdAt: string) => ({
      contentHash: hash,
      createdOn: createdAt.slice(0, 10),
      createdAt,
    });
    const snapshots = [
      snap("a", "2026-12-11T01:00:00Z"),
      snap("b", "2026-12-12T01:00:00Z"),
      snap("a", "2026-12-13T01:00:00Z"),
    ];
    expect(plannerDuplicatesMetric(w, snapshots)).toMatchObject({
      status: "ON_TARGET",
      value: 0,
      total: 3,
    });
    expect(
      plannerDuplicatesMetric(w, [...snapshots, snap("a", "2026-12-14T01:00:00Z")]).value,
    ).toBe(1);
  });
});

describe("ratioMetric", () => {
  it("compares the share with a floor or a ceiling, and needs at least one item", () => {
    expect(ratioMetric("ai_suggestions", 6, 10, { atLeast: 0.6 }).status).toBe("ON_TARGET");
    expect(ratioMetric("ai_suggestions", 5, 10, { atLeast: 0.6 }).status).toBe("BELOW");
    expect(ratioMetric("tier1_undone", 2, 10, { atMost: 0.15 }).status).toBe("BELOW");
    expect(ratioMetric("memories_approved", 0, 0, { atLeast: 0.7 }).status).toBe("NO_DATA");
  });
});
