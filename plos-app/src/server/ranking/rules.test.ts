import { describe, expect, it } from "vitest";
import {
  DO_NOW_LIMIT,
  TODAY_LIMIT,
  effortFactor,
  rank,
  ruleFirstStep,
  ruleReason,
  urgency,
  type Candidate,
  type RankContext,
  splitRanking,
} from "./rules";

const TODAY = "2026-12-12";
const ctx = (over: Partial<RankContext> = {}): RankContext => ({
  today: TODAY,
  neglected: new Set(),
  nextFreeMinutes: null,
  feedback: [],
  ...over,
});
const task = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  key: `task:${id}`,
  kind: "TASK",
  refId: id,
  title: id,
  pillarKey: "CAREER",
  priority: "P3",
  effortMin: 30,
  ...over,
});

describe("urgency", () => {
  it("rises with overdue days, then due today, tomorrow, this week, planned", () => {
    const u = (over: Partial<Candidate>) => urgency(task("x", over), TODAY);
    expect(u({ dueDate: "2026-12-10" })).toBeCloseTo(3.2);
    expect(u({ dueDate: "2026-11-01" })).toBeCloseTo(3.7);
    expect(u({ dueDate: TODAY })).toBe(2.5);
    expect(u({ dueDate: "2026-12-13" })).toBe(1.8);
    expect(u({ dueDate: "2026-12-18" })).toBe(1.3);
    expect(u({ plannedFor: TODAY })).toBe(1.5);
    expect(u({})).toBe(1);
  });
});

describe("rank (PRD §8.3)", () => {
  it("orders by urgency × importance ÷ effort and fills Do now (3) then Today (5)", () => {
    const items = [
      task("overdue-p1", { dueDate: "2026-12-10", priority: "P1" }),
      task("today-p3", { dueDate: TODAY }),
      task("someday-p4", { priority: "P4" }),
      task("long-today", { dueDate: TODAY, effortMin: 240 }),
      ...Array.from({ length: 6 }, (_, i) => task(`filler-${i}`)),
    ];
    const out = rank(items, ctx());
    expect(out.doNow).toHaveLength(DO_NOW_LIMIT);
    expect(out.today).toHaveLength(TODAY_LIMIT);
    expect(out.doNow.map((i) => i.refId).slice(0, 2)).toEqual(["overdue-p1", "today-p3"]);
    expect(out.doNow[0]!.reason).toBe("Overdue by 2 days · P1 priority");
    const all = [...out.doNow, ...out.today].map((i) => i.refId);
    expect(all).not.toContain("someday-p4");
  });

  it("boosts neglected pillars and work that fits the next free slot", () => {
    const a = task("a", { pillarKey: "HEALTH" });
    const b = task("b", { pillarKey: "CAREER" });
    expect(rank([a, b], ctx({ neglected: new Set(["HEALTH"]) })).doNow[0]!.refId).toBe("a");
    const short = task("short", { effortMin: 30, pillarKey: "HOME" });
    const long = task("long", { effortMin: 45, pillarKey: "HOME" });
    const fit = rank([short, long], ctx({ nextFreeMinutes: 40 }));
    expect(fit.doNow[0]!.refId).toBe("short");
  });

  it("hides snoozed items until their date and lowers not-relevant and similar ones", () => {
    const a = task("a", { dueDate: TODAY });
    const b = task("b", { pillarKey: "MIND" });
    const c = task("c", { pillarKey: "MIND", priority: "P2" });
    const snoozed = rank(
      [a, b],
      ctx({ feedback: [{ candidateKey: "task:a", kind: "SNOOZE", untilDate: "2026-12-13" }] }),
    );
    expect(snoozed.doNow.map((i) => i.refId)).toEqual(["b"]);
    const back = rank(
      [a],
      ctx({ feedback: [{ candidateKey: "task:a", kind: "SNOOZE", untilDate: TODAY }] }),
    );
    expect(back.doNow.map((i) => i.refId)).toEqual(["a"]);

    const base = rank([a, b, c], ctx());
    const after = rank(
      [a, b, c],
      ctx({
        feedback: [{ candidateKey: "task:b", kind: "NOT_RELEVANT", untilDate: "2026-12-26" }],
      }),
    );
    const score = (r: typeof base, id: string) =>
      [...r.doNow, ...r.today].find((i) => i.refId === id)!.score;
    expect(score(after, "b")).toBeCloseTo(score(base, "b") * 0.3);
    expect(score(after, "c")).toBeCloseTo(score(base, "c") * 0.7);
    expect(score(after, "a")).toBe(score(base, "a"));
  });

  it("drops a nudge about something already listed", () => {
    const goal: Candidate = {
      key: "goal-gap:g1",
      kind: "GOAL_GAP",
      refId: "g1",
      title: "Run 10k",
      pillarKey: "HEALTH",
      goalStatus: "OFF_TRACK",
    };
    const nudge: Candidate = {
      key: "nudge:n1",
      kind: "NUDGE",
      refId: "n1",
      title: "A goal hasn't moved",
      pillarKey: "HEALTH",
      entity: { type: "goal", id: "g1" },
      severity: "INFO",
    };
    const other: Candidate = {
      ...nudge,
      key: "nudge:n2",
      refId: "n2",
      entity: { type: "habit", id: "h" },
    };
    const out = rank([goal, nudge, other], ctx());
    expect([...out.doNow, ...out.today].map((i) => i.candidateKey)).toEqual([
      "nudge:n2",
      "goal-gap:g1",
    ]);
  });

  it("never puts a goal, or a reminder about goals, in Do now", () => {
    const goal: Candidate = {
      key: "goal-gap:g1",
      kind: "GOAL_GAP",
      refId: "g1",
      title: "Run 10k",
      pillarKey: "HEALTH",
      goalStatus: "OFF_TRACK",
      linkUrl: "/goals",
    };
    const reminder: Candidate = {
      key: "nudge:n1",
      kind: "NUDGE",
      refId: "n1",
      title: "A goal has gone quiet",
      pillarKey: "HEALTH",
      severity: "ALERT",
      linkUrl: "/goals",
    };
    const only = rank([goal, reminder], ctx());
    expect(only.doNow).toEqual([]);
    expect(only.today).toHaveLength(2);

    const withTask = rank([goal, reminder, task("a")], ctx());
    expect(withTask.doNow.map((i) => i.candidateKey)).toEqual(["task:a"]);
    // The stored list, read back in order, splits the same way.
    const stored = [...withTask.doNow, ...withTask.today];
    expect(splitRanking(stored)).toEqual({ doNow: withTask.doNow, today: withTask.today });
  });
});

describe("why am I seeing this (F8)", () => {
  it("explains each factor that moved the score, in plain words", () => {
    const out = rank(
      [task("a", { dueDate: "2026-12-10", priority: "P1", pillarKey: "HEALTH", effortMin: 15 })],
      ctx({ neglected: new Set(["HEALTH"]), nextFreeMinutes: 20 }),
    );
    expect(out.doNow[0]!.why).toEqual([
      { factor: "urgency", text: "Overdue by 2 days", effect: "up" },
      { factor: "importance", text: "P1 priority", effect: "up" },
      {
        factor: "neglect",
        text: "This pillar has a low score or no activity for 7 days",
        effect: "up",
      },
      { factor: "time_fit", text: "Fits your next free slot (20 min)", effect: "up" },
      { factor: "effort", text: "Quick: about 15 min", effect: "up" },
    ]);
  });

  it("says when something lowered it: long work, low priority, not relevant", () => {
    const out = rank(
      [task("b", { priority: "P4", effortMin: 120 }), task("c", { pillarKey: "MIND" })],
      ctx({
        nextFreeMinutes: 60,
        feedback: [{ candidateKey: "task:c", kind: "NOT_RELEVANT", untilDate: "2026-12-26" }],
      }),
    );
    const why = (id: string) => [...out.doNow, ...out.today].find((i) => i.refId === id)!.why;
    expect(why("b")).toEqual([
      { factor: "urgency", text: "No due date", effect: "neutral" },
      { factor: "importance", text: "P4 priority", effect: "down" },
      { factor: "time_fit", text: "Longer than your next free slot (60 min)", effect: "neutral" },
      { factor: "effort", text: "About 120 min, so it ranks a little lower", effect: "down" },
    ]);
    expect(why("c").at(-1)).toEqual({
      factor: "feedback",
      text: "You marked it not relevant",
      effect: "down",
    });
  });
});

describe("wording", () => {
  it("keeps reasons short and gives a concrete first step", () => {
    expect(ruleReason(task("x", { plannedFor: TODAY, goalLinked: true }), TODAY)).toBe(
      "Planned for today · moves a goal",
    );
    expect(ruleReason({ ...task("k"), kind: "KEY_DATE", daysAway: 1 }, TODAY)).toBe(
      "It's tomorrow",
    );
    expect(ruleFirstStep(task("x", { firstSubtask: "Outline" }))).toBe("Start with: Outline");
    expect(ruleFirstStep(task("x"))).toBe("Spend the first 10 minutes on it");
    expect(effortFactor(5)).toBe(0.75);
    expect(effortFactor(600)).toBe(4);
  });
});
