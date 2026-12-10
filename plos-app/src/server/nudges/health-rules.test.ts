import { describe, expect, it } from "vitest";
import { fallbackSteps } from "../health/coach";
import {
  checkupDueRule,
  doseMissedRule,
  lowSleepRule,
  noCheckInRule,
  noWorkoutRule,
} from "./health-rules";

// Wednesday 16 Dec 2026, IST.
const ctx = {
  userId: "u1",
  now: new Date("2026-12-16T06:00:00Z"),
  today: "2026-12-16",
  minutesIst: 690,
  pillarId: "p-health",
};

describe("health nudges (PRD §8.6 Health)", () => {
  it("asks for a check-in after 3 quiet days, only once check-ins have started", () => {
    expect(noCheckInRule(null, ctx)).toEqual([]);
    expect(noCheckInRule("2026-12-14", ctx)).toEqual([]);
    expect(noCheckInRule("2026-12-13", ctx)[0]).toMatchObject({
      kind: "health_no_checkin",
      linkUrl: "/health",
      pillarId: "p-health",
    });
  });

  it("nudges after 5 days without a workout", () => {
    expect(noWorkoutRule("2026-12-12", ctx)).toEqual([]);
    expect(noWorkoutRule("2026-12-11", ctx)).toHaveLength(1);
  });

  it("flags short sleep over the week without showing the values", () => {
    expect(lowSleepRule([6, 6, 6], 7, ctx)).toEqual([]); // too few nights
    const drafts = lowSleepRule([6, 6.5, 7, 6], 7, ctx);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.body).not.toMatch(/6\.\d|6 hours/);
    expect(lowSleepRule([7, 8, 7, 7.5], 7, ctx)).toEqual([]);
  });

  it("raises one missed-dose nudge per day", () => {
    expect(doseMissedRule(0, ctx)).toEqual([]);
    expect(doseMissedRule(2, ctx)[0]!.dedupeKey).toBe("dose_missed:2026-12-16");
  });

  it("reminds about a checkup 14 and 3 days ahead, and when overdue", () => {
    const c = (nextDueOn: string) => ({ id: "c1", type: "Dental", nextDueOn });
    expect(checkupDueRule([c("2026-12-31")], ctx)).toEqual([]); // 15 days
    expect(checkupDueRule([c("2026-12-30")], ctx)[0]!.dedupeKey).toBe(
      "checkup_due:c1:2026-12-30:14",
    );
    expect(checkupDueRule([c("2026-12-19")], ctx)[0]!.dedupeKey).toBe(
      "checkup_due:c1:2026-12-19:3",
    );
    const overdue = checkupDueRule([c("2026-12-10")], ctx)[0]!;
    expect(overdue).toMatchObject({
      dedupeKey: "checkup_due:c1:2026-12-10:overdue",
      severity: "WARN",
    });
  });
});

describe("health coach without the AI (FR-HLT-05)", () => {
  it("suggests small steps from the numbers, at most 3", () => {
    const steps = fallbackSteps({
      sleepAverage: 6,
      stepsAverage: 4000,
      workoutDays: 1,
      latestWeight: null,
      checkInDays: 10,
    });
    expect(steps.map((s) => s.title)).toEqual([
      "A 20-minute walk after dinner",
      "Start winding down 30 minutes earlier",
      "A 10-minute walk after lunch",
    ]);
    expect(
      fallbackSteps({
        sleepAverage: 8,
        stepsAverage: 9000,
        workoutDays: 5,
        latestWeight: null,
        checkInDays: 12,
      }),
    ).toEqual([]);
  });
});
