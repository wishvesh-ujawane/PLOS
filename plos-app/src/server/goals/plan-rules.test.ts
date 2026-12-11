import { describe, expect, it } from "vitest";
import { sanitizePlan, type GoalPlanFacts, type RawGoalPlan } from "./plan-rules";

// Friday 11 Dec 2026; the exam is on 31 Dec.
const facts: GoalPlanFacts = {
  goalId: "g1",
  title: "Pass CCAR-P",
  description: null,
  pillarKey: "LEARNING",
  pillarName: "Learning",
  horizon: "SHORT",
  targetDate: "2026-12-31",
  progress: 20,
  today: "2026-12-11",
  criteria: ["Booked the exam"],
  openTasks: ["Read chapter 3"],
  habits: [{ title: "Morning flashcards", when: "Weekdays 7:00 AM" }],
};

const raw: RawGoalPlan = {
  criteria: ["booked the exam", "Scored 80% on a mock test", "Passed the exam"],
  repeating: [
    { title: "Study session", repeat: "WEEKLY", weekday: 6, estimateMin: 90, reason: "Steady." },
    { title: "Quick review", repeat: "DAILY", weekday: null, estimateMin: 15, reason: "Recall." },
    { title: "Read chapter 3", repeat: "WEEKLY", weekday: 2, estimateMin: 30, reason: "Dup." },
  ],
  habits: [
    {
      title: "Evening recap",
      details: null,
      daysOfWeek: [5, 1, 1, 3],
      timeMin: 22 * 60,
      minutes: 10,
      reason: "Small and steady.",
    },
    {
      title: "Morning flashcards",
      details: null,
      daysOfWeek: [],
      timeMin: null,
      minutes: null,
      reason: "Already a habit.",
    },
  ],
  milestones: [
    { title: "Mock test 2", dueDate: "2026-12-27", estimateMin: 120, reason: "Check readiness." },
    { title: "After the exam", dueDate: "2027-01-05", estimateMin: null, reason: "Too late." },
    { title: "Mock test 1", dueDate: "2026-12-20", estimateMin: 120, reason: "Baseline." },
    { title: "Yesterday", dueDate: "2026-12-10", estimateMin: null, reason: "Past." },
  ],
};

describe("sanitizePlan (FR-GOL-04)", () => {
  const items = sanitizePlan(raw, facts, 20);
  const titles = (type: string) =>
    items.filter((i) => i.type === type).map((i) => String(i.payload.title));

  it("skips what the goal already has, ignoring case", () => {
    expect(titles("goal_criterion.create")).toEqual([
      "Scored 80% on a mock test",
      "Passed the exam",
    ]);
    expect(titles("habit.create")).toEqual(["Evening recap"]);
    expect(titles("task.create")).not.toContain("Read chapter 3");
  });

  it("starts repeating tasks from tomorrow or the next chosen weekday", () => {
    const tasks = items.filter((i) => i.type === "task.create" && i.payload.repeatRule);
    expect(tasks.map((t) => [t.payload.title, t.payload.repeatRule, t.payload.dueDate])).toEqual([
      ["Study session", "WEEKLY", "2026-12-12"],
      ["Quick review", "DAILY", "2026-12-12"],
    ]);
    expect(tasks[0]!.reason).toBe("Every Saturday, about 90 minutes. Steady.");
  });

  it("keeps milestones between tomorrow and the target date, in date order", () => {
    const milestones = items.filter((i) => i.type === "task.create" && !i.payload.repeatRule);
    expect(milestones.map((m) => [m.payload.title, m.payload.dueDate])).toEqual([
      ["Mock test 1", "2026-12-20"],
      ["Mock test 2", "2026-12-27"],
    ]);
    expect(milestones[0]!.reason).toBe("By 20 Dec. Baseline.");
  });

  it("gives habits their days once, in order, with the goal's pillar", () => {
    const habit = items.find((i) => i.type === "habit.create")!;
    expect(habit.payload).toEqual({
      title: "Evening recap",
      pillarKey: "LEARNING",
      daysOfWeek: [1, 3, 5],
      timeMin: 1320,
      minutes: 10,
    });
    expect(habit.reason).toBe("Mon, Wed, Fri at 10:00 PM. Small and steady.");
  });

  it("leaves room only for the criteria the goal can still take", () => {
    const full = sanitizePlan(raw, facts, 2);
    expect(full.filter((i) => i.type === "goal_criterion.create")).toHaveLength(1);
  });
});
