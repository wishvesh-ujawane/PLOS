import { describe, expect, it } from "vitest";
import {
  nextOccurrence,
  openPromisesText,
  promiseDay,
  reachOutStatus,
  splitPromises,
  type PromiseFacts,
} from "./relations";

const promise = (id: string, over: Partial<PromiseFacts> = {}): PromiseFacts => ({
  id,
  priority: "P3",
  dueDate: null,
  plannedFor: null,
  completedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

describe("promises (FR-REL-06)", () => {
  const today = "2026-12-07";

  it("puts the open ones soonest first, overdue at the top and no day last", () => {
    const { open } = splitPromises(
      [
        promise("none"),
        promise("later", { dueDate: "2026-12-20" }),
        promise("planned", { plannedFor: "2026-12-09" }),
        promise("overdue", { dueDate: "2026-12-01" }),
        promise("today", { dueDate: today }),
        promise("urgent-none", { priority: "P1" }),
        promise("lapsed-plan", { plannedFor: "2026-12-02" }),
      ],
      today,
    );
    expect(open.map((p) => p.id)).toEqual([
      "overdue",
      "today",
      "planned",
      "later",
      "urgent-none",
      "lapsed-plan",
      "none",
    ]);
  });

  it("keeps the last five completed, newest first", () => {
    const done = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      promise(`k${n}`, { completedAt: `2026-12-0${n}T10:00:00.000Z` }),
    );
    const { open, kept } = splitPromises(done, today);
    expect(open).toEqual([]);
    expect(kept.map((p) => p.id)).toEqual(["k7", "k6", "k5", "k4", "k3"]);
  });

  it("leaves a just-ticked promise where it was", () => {
    const list = [
      promise("a", { dueDate: "2026-12-08", completedAt: "2026-12-07T10:00:00.000Z" }),
      promise("b", { dueDate: "2026-12-09" }),
    ];
    const held = splitPromises(list, today, new Set(["a"]));
    expect([held.open.map((p) => p.id), held.kept]).toEqual([["a", "b"], []]);
    expect(splitPromises(list, today).kept.map((p) => p.id)).toEqual(["a"]);
  });

  it("takes the due date as its day, else a plan that hasn't passed", () => {
    expect(promiseDay({ dueDate: "2026-12-01", plannedFor: today }, today)).toBe("2026-12-01");
    expect(promiseDay({ dueDate: null, plannedFor: today }, today)).toBe(today);
    expect(promiseDay({ dueDate: null, plannedFor: "2026-12-06" }, today)).toBeNull();
  });

  it("counts them in words", () => {
    expect([openPromisesText(1), openPromisesText(3)]).toEqual([
      "1 open promise",
      "3 open promises",
    ]);
  });
});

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
