import { describe, expect, it } from "vitest";
import {
  canRetry,
  jobContext,
  nudgesKey,
  morningKey,
  reviewDraftKey,
  tickKey,
  upkeepKey,
} from "./schedule";

describe("job schedule", () => {
  it("tick keys are 5-minute UTC slots", () => {
    expect(tickKey(new Date("2026-12-07T10:04:59Z"))).toBe("tick:2026-12-07T10:00Z");
    expect(tickKey(new Date("2026-12-07T10:05:00Z"))).toBe("tick:2026-12-07T10:05Z");
  });

  it("upkeep is due once per IST day from 3:00 AM", () => {
    expect(upkeepKey(jobContext(new Date("2026-12-06T21:29:00Z")))).toBeNull(); // 2:59 AM IST
    expect(upkeepKey(jobContext(new Date("2026-12-06T21:30:00Z")))).toBe("upkeep:2026-12-07");
    expect(upkeepKey(jobContext(new Date("2026-12-07T18:29:00Z")))).toBe("upkeep:2026-12-07");
  });

  it("nudges run hourly per user in IST", () => {
    expect(nudgesKey(jobContext(new Date("2026-12-07T03:59:00Z")), "u1")).toBe(
      "nudges:u1:2026-12-07T09",
    );
    expect(nudgesKey(jobContext(new Date("2026-12-07T18:30:00Z")), "u1")).toBe(
      "nudges:u1:2026-12-08T00",
    );
  });

  it("retries failed or crashed runs, at most 3 attempts", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    expect(canRetry({ status: "FAILED", attempts: 1, startedAt: minutesAgo(1) }, now)).toBe(true);
    expect(canRetry({ status: "FAILED", attempts: 3, startedAt: minutesAgo(1) }, now)).toBe(false);
    expect(canRetry({ status: "RUNNING", attempts: 1, startedAt: minutesAgo(5) }, now)).toBe(false);
    expect(canRetry({ status: "RUNNING", attempts: 2, startedAt: minutesAgo(11) }, now)).toBe(true);
    expect(canRetry({ status: "SUCCEEDED", attempts: 1, startedAt: minutesAgo(60) }, now)).toBe(
      false,
    );
  });
});

describe("weekly review draft job (PRD §8.5)", () => {
  it("is due on Sundays from 5:00 PM IST, once per week", () => {
    // Sunday 13 Dec 2026.
    expect(reviewDraftKey(jobContext(new Date("2026-12-13T11:29:00Z")), "u1")).toBeNull(); // 4:59 PM
    expect(reviewDraftKey(jobContext(new Date("2026-12-13T11:30:00Z")), "u1")).toBe(
      "review_draft:u1:2026-12-07",
    );
    expect(reviewDraftKey(jobContext(new Date("2026-12-12T12:00:00Z")), "u1")).toBeNull(); // Saturday
  });
});

describe("ranking job", () => {
  it("runs once per user and day from 6:00 AM IST", () => {
    expect(morningKey(jobContext(new Date("2026-12-12T00:25:00Z")), "u1")).toBeNull(); // 5:55 AM IST
    expect(morningKey(jobContext(new Date("2026-12-12T00:30:00Z")), "u1")).toBe(
      "morning:u1:2026-12-12",
    );
  });
});
