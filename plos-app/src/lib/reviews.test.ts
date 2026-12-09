import { describe, expect, it } from "vitest";
import { isReviewDue, reviewWeekFor } from "./reviews";

describe("weekly review rules (PRD §7.4)", () => {
  it("reviews this week from Friday and catch up on last week before that", () => {
    // Week of Mon 7 Dec 2026.
    expect(reviewWeekFor("2026-12-11")).toBe("2026-12-07"); // Friday
    expect(reviewWeekFor("2026-12-13")).toBe("2026-12-07"); // Sunday
    expect(reviewWeekFor("2026-12-14")).toBe("2026-12-07"); // Monday after
    expect(reviewWeekFor("2026-12-10")).toBe("2026-11-30"); // Thursday
  });

  it("is due 7 days after the last review, or on Sunday before the first (FR-REV-01)", () => {
    expect(isReviewDue(null, "2026-12-13")).toBe(true);
    expect(isReviewDue(null, "2026-12-12")).toBe(false);
    expect(isReviewDue("2026-12-06", "2026-12-12")).toBe(false);
    expect(isReviewDue("2026-12-06", "2026-12-13")).toBe(true);
  });
});
