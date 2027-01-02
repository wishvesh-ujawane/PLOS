import { describe, expect, it, vi } from "vitest";
import { addReview, OUTCOME_MAX, pastReviews, reviewDue, titleForAi } from "@/lib/notes";
import { DECISION_DETECTORS } from "./decision-detectors";
import { decisionReviewRule, type DecisionRow } from "./decision-rules";
import type { DetectorContext } from "./rules";

const findMany = vi.hoisted(() => vi.fn<(args: { where: object }) => Promise<object[]>>());
vi.mock("@/lib/db", () => ({ prisma: { note: { findMany } } }));

/** 9:30 IST on the given day. */
const on = (today: string): DetectorContext => ({
  userId: "u1",
  now: new Date(`${today}T04:00:00.000Z`),
  today,
  minutesIst: 570,
});

const row = (over: Partial<DecisionRow> = {}): DecisionRow => ({
  id: "d1",
  title: "Rent for one more year",
  pillarId: "p1",
  reviewOn: "2027-03-10",
  reviewedAt: null,
  ...over,
});

const keys = (r: DecisionRow, today: string) =>
  decisionReviewRule([r], on(today)).map((d) => d.dedupeKey);

describe("decisionReviewRule (FR-LIB-02)", () => {
  it("is quiet the day before, and speaks on the day and after", () => {
    expect(keys(row(), "2027-03-09")).toEqual([]);
    expect(keys(row(), "2027-03-10")).toEqual(["decision_review:d1:2027-03-10"]);
    expect(keys(row(), "2027-04-01")).toEqual(["decision_review:d1:2027-03-10"]);
  });

  it("names the decision and opens it, with nothing of it in the body", () => {
    const [draft] = decisionReviewRule([row()], on("2027-03-10"));
    expect(draft).toMatchObject({
      kind: "decision_review",
      title: "Time to look back: Rent for one more year",
      linkUrl: "/library?item=d1",
      entityType: "note",
      entityId: "d1",
      pillarId: "p1",
    });
    expect(draft!.body).not.toContain("Rent");
  });

  it("stops after a review, and returns only for a newer date", () => {
    // 00:30 IST on the review day is still the day before in UTC.
    const reviewed = row({ reviewedAt: "2027-03-09T19:00:00.000Z" });
    expect(keys(reviewed, "2027-03-10")).toEqual([]);
    expect(keys(reviewed, "2027-12-31")).toEqual([]);
    const moved = { ...reviewed, reviewOn: "2027-06-01" };
    expect(keys(moved, "2027-05-31")).toEqual([]);
    expect(keys(moved, "2027-06-01")).toEqual(["decision_review:d1:2027-06-01"]);
  });

  it("never speaks without a date", () => {
    expect(keys(row({ reviewOn: null }), "2030-01-01")).toEqual([]);
    expect(reviewDue({ reviewOn: null, reviewedAt: null }, "2030-01-01")).toBe(false);
  });

  it("reads decisions only, up to today", async () => {
    findMany.mockResolvedValueOnce([]);
    await DECISION_DETECTORS[0]!.run(on("2027-03-10"));
    expect(findMany.mock.calls[0]![0].where).toEqual({
      userId: "u1",
      kind: "DECISION",
      reviewOn: { lte: new Date("2027-03-10T00:00:00.000Z") },
    });
  });

  it("keeps a decision's title away from AI features (FR-LIB-05)", () => {
    const [draft] = decisionReviewRule([row()], on("2027-03-10"));
    expect(titleForAi(draft!.title, draft!.linkUrl)).toBe("A decision to look back on");
    expect(titleForAi("A goal has gone quiet", "/goals")).toBe("A goal has gone quiet");
  });
});

describe("past reviews", () => {
  const first = addReview(null, {
    on: "2027-03-10",
    sameAgain: "YES",
    text: "Rent held.\n\nGood.",
  });

  it("keeps earlier ones, newest first", () => {
    const both = addReview(first, { on: "2027-09-10", sameAgain: "PARTLY", text: "Rent rose." });
    expect(both.startsWith("Reviewed 2027-09-10\nSame again: Partly\nRent rose.\n\n")).toBe(true);
    expect(pastReviews(both)).toEqual([
      { on: "2027-09-10", sameAgain: "Partly", text: "Rent rose." },
      { on: "2027-03-10", sameAgain: "Yes", text: "Rent held.\n\nGood." },
    ]);
  });

  it("never refuses a new one: the oldest make room", () => {
    let outcome: string | null = null;
    for (let day = 10; day < 22; day++) {
      outcome = addReview(outcome, {
        on: `2027-03-${day}`,
        sameAgain: "NO",
        text: "x".repeat(10_000),
      });
    }
    const kept = pastReviews(outcome);
    expect(outcome!.length).toBeLessThanOrEqual(OUTCOME_MAX);
    expect(kept[0]!.on).toBe("2027-03-21");
    expect(kept.length).toBeGreaterThan(1);
    expect(kept.at(-1)!.on > "2027-03-10").toBe(true);
  });

  it("shows nothing for none, and other text as it is", () => {
    expect(pastReviews(null)).toEqual([]);
    expect(pastReviews("Worked out")).toEqual([{ on: "", sameAgain: "", text: "Worked out" }]);
  });
});
