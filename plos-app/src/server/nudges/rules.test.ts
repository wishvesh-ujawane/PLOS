import { describe, expect, it } from "vitest";
import {
  brokenStreakRule,
  emptyPlanRule,
  overdueTasksRule,
  staleGoalRule,
  streakEndingYesterday,
  type DetectorContext,
} from "./rules";

// Saturday 12 Dec 2026, 7:00 PM IST.
const NOW = new Date("2026-12-12T13:30:00Z");
const ctx = (over: Partial<DetectorContext> = {}): DetectorContext => ({
  userId: "u1",
  now: NOW,
  today: "2026-12-12",
  minutesIst: 19 * 60,
  ...over,
});
const END_OF_TODAY = new Date("2026-12-12T18:30:00Z");

describe("staleGoalRule", () => {
  it("flags goals unchanged for 7+ days, one per goal per week, with a neutral title", () => {
    const drafts = staleGoalRule(
      [
        { id: "g1", title: "Run a 10k", progress: 40, lastChangedOn: "2026-12-05" },
        { id: "g2", title: "Read more", progress: 10, lastChangedOn: "2026-12-06" },
      ],
      ctx(),
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      kind: "stale_goal",
      dedupeKey: "stale_goal:g1:2026-12-07",
      severity: "WARN",
      entityId: "g1",
      linkUrl: "/goals",
    });
    expect(drafts[0].title).not.toContain("Run a 10k");
    expect(drafts[0].body).toContain("7 days");
    expect(drafts[0].expiresAt).toEqual(new Date(NOW.getTime() + 14 * 86_400_000));
  });

  it("keeps the 5 stalest goals", () => {
    const goals = Array.from({ length: 7 }, (_, i) => ({
      id: `g${i}`,
      title: `Goal ${i}`,
      progress: 0,
      lastChangedOn: `2026-11-${String(10 + i).padStart(2, "0")}`,
    }));
    expect(staleGoalRule(goals, ctx()).map((d) => d.entityId)).toEqual([
      "g0",
      "g1",
      "g2",
      "g3",
      "g4",
    ]);
  });
});

describe("brokenStreakRule", () => {
  const habit = (doneDays: string[]) => [{ id: "h1", title: "Meditate", doneDays }];
  const threeDays = ["2026-12-11", "2026-12-10", "2026-12-09"];

  it("counts consecutive days ending yesterday", () => {
    expect(streakEndingYesterday([...threeDays, "2026-12-07"], "2026-12-12")).toBe(3);
    expect(streakEndingYesterday(["2026-12-10"], "2026-12-12")).toBe(0);
  });

  it("flags a 3+ day streak with no check-in today, from 6 PM IST", () => {
    const [draft] = brokenStreakRule(habit(threeDays), ctx());
    expect(draft).toMatchObject({
      kind: "broken_streak",
      dedupeKey: "broken_streak:h1:2026-12-12",
      entityId: "h1",
      expiresAt: END_OF_TODAY,
    });
    expect(draft.body).toContain("3-day streak");
  });

  it("stays quiet before 6 PM, when done today, or for short streaks", () => {
    expect(brokenStreakRule(habit(threeDays), ctx({ minutesIst: 17 * 60 + 59 }))).toEqual([]);
    expect(brokenStreakRule(habit([...threeDays, "2026-12-12"]), ctx())).toEqual([]);
    expect(brokenStreakRule(habit(["2026-12-11", "2026-12-10"]), ctx())).toEqual([]);
  });
});

describe("overdueTasksRule", () => {
  it("needs at least 3 overdue P1/P2 tasks", () => {
    expect(overdueTasksRule(2, ctx())).toEqual([]);
  });

  it("is one roll-up per day, warning below 5 and alert from 5", () => {
    expect(overdueTasksRule(3, ctx())[0]).toMatchObject({
      dedupeKey: "overdue_tasks:2026-12-12",
      severity: "WARN",
      expiresAt: END_OF_TODAY,
    });
    expect(overdueTasksRule(5, ctx())[0].severity).toBe("ALERT");
  });
});

describe("emptyPlanRule", () => {
  it("flags a day with no priorities and no blocks", () => {
    expect(emptyPlanRule({ priorityCount: 0, blockCount: 0 }, ctx())[0]).toMatchObject({
      dedupeKey: "empty_plan:2026-12-12",
      severity: "INFO",
      linkUrl: "/planning",
    });
  });

  it("is satisfied by either priorities or blocks", () => {
    expect(emptyPlanRule({ priorityCount: 1, blockCount: 0 }, ctx())).toEqual([]);
    expect(emptyPlanRule({ priorityCount: 0, blockCount: 2 }, ctx())).toEqual([]);
  });
});
