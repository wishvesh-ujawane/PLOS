import { describe, expect, it } from "vitest";
import {
  brokenStreakRule,
  emptyPlanRule,
  eveningCloseoutRule,
  examDateRule,
  focusCountRule,
  focusEndedRule,
  goalCriteriaMetRule,
  inboxWaitingRule,
  keyDateRule,
  keyDateStage,
  outOfTouchRule,
  overdueTasksRule,
  staleGoalRule,
  visionDateRule,
  voucherExpiryRule,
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

describe("goalCriteriaMetRule (F7)", () => {
  it("suggests marking a goal done only when every criterion is met", () => {
    const drafts = goalCriteriaMetRule(
      [
        { id: "g1", title: "Run a 10k", met: 3, total: 3 },
        { id: "g2", title: "Learn Spanish", met: 2, total: 3 },
        { id: "g3", title: "No criteria", met: 0, total: 0 },
      ],
      ctx(),
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      kind: "goal_criteria_met",
      dedupeKey: "goal_criteria_met:g1",
      severity: "INFO",
      linkUrl: "/goals",
      entityType: "goal",
      entityId: "g1",
    });
    expect(drafts[0]!.title).not.toContain("10k");
  });
});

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
  const habit = (over: Partial<{ streak: number; doneToday: boolean; dueToday: boolean }> = {}) => [
    { id: "h1", title: "Meditate", streak: 3, doneToday: false, dueToday: true, ...over },
  ];

  it("flags a 3+ day streak with no check-in today, from 6 PM IST", () => {
    const [draft] = brokenStreakRule(habit(), ctx());
    expect(draft).toMatchObject({
      kind: "broken_streak",
      dedupeKey: "broken_streak:h1:2026-12-12",
      entityId: "h1",
      expiresAt: END_OF_TODAY,
    });
    expect(draft.body).toContain("3-day streak");
  });

  it("stays quiet before 6 PM, when done or not due today, or for short streaks", () => {
    expect(brokenStreakRule(habit(), ctx({ minutesIst: 17 * 60 + 59 }))).toEqual([]);
    expect(brokenStreakRule(habit({ doneToday: true }), ctx())).toEqual([]);
    expect(brokenStreakRule(habit({ dueToday: false }), ctx())).toEqual([]);
    expect(brokenStreakRule(habit({ streak: 2 }), ctx())).toEqual([]);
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
  it("points to Plan your day until it's finished or skipped", () => {
    expect(emptyPlanRule({ started: false }, ctx())[0]).toMatchObject({
      dedupeKey: "empty_plan:2026-12-12",
      severity: "INFO",
      title: "Plan your day",
      linkUrl: "/today",
      expiresAt: END_OF_TODAY,
    });
    expect(emptyPlanRule({ started: true }, ctx())).toEqual([]);
  });
});
describe("keyDateRule", () => {
  const row = (nextOccurrence: string | null, leadDays = [14, 7, 1]) => [
    { id: "k1", title: "Asha's birthday", personId: "p1", nextOccurrence, leadDays },
  ];

  it("picks the smallest lead time that covers the date", () => {
    expect(keyDateStage(20, [14, 7, 1])).toBeNull();
    expect(keyDateStage(14, [14, 7, 1])).toBe(14);
    expect(keyDateStage(8, [14, 7, 1])).toBe(14);
    expect(keyDateStage(7, [14, 7, 1])).toBe(7);
    expect(keyDateStage(0, [14, 7, 1])).toBe(1);
    expect(keyDateStage(0, [])).toBeNull();
    expect(keyDateStage(-1, [14])).toBeNull();
  });

  it("creates one nudge per stage, expiring at the end of the day itself", () => {
    const [draft] = keyDateRule(row("2026-12-20"), ctx(), "pil-rel");
    expect(draft).toMatchObject({
      kind: "key_date",
      dedupeKey: "key_date:k1:2026-12-20:14",
      severity: "INFO",
      title: "A key date is coming up",
      linkUrl: "/relations/p1",
      pillarId: "pil-rel",
      expiresAt: new Date("2026-12-20T18:30:00Z"),
    });
    expect(draft.body).toContain("in 8 days");
    expect(keyDateRule(row("2026-12-13"), ctx())[0]).toMatchObject({
      dedupeKey: "key_date:k1:2026-12-13:1",
      severity: "WARN",
    });
    expect(keyDateRule(row("2026-12-12"), ctx())[0].title).toBe("A key date is today");
  });

  it("stays quiet outside the lead times or for a passed one-off date", () => {
    expect(keyDateRule(row("2027-01-10"), ctx())).toEqual([]);
    expect(keyDateRule(row(null), ctx())).toEqual([]);
  });

  it("keeps names out of the title", () => {
    expect(keyDateRule(row("2026-12-13"), ctx())[0].title).not.toContain("Asha");
  });
});

describe("outOfTouchRule", () => {
  const person = (id: string, daysSince: number, contactEveryDays = 7, hasContact = true) => ({
    id,
    name: `Person ${id}`,
    contactEveryDays,
    daysSince,
    hasContact,
  });

  it("flags people past their target, most overdue first, at most 5", () => {
    const people = [
      person("a", 6),
      person("b", 7),
      person("c", 30, 10),
      ...["d", "e", "f", "g"].map((id) => person(id, 8)),
    ];
    const drafts = outOfTouchRule(people, ctx());
    expect(drafts).toHaveLength(5);
    expect(drafts[0]).toMatchObject({
      dedupeKey: "out_of_touch:c:2026-12-07",
      linkUrl: "/relations/c",
      entityType: "person",
    });
    expect(drafts.map((d) => d.entityId)).not.toContain("a");
    expect(drafts[0].title).not.toContain("Person");
  });

  it("words the body for someone never contacted", () => {
    expect(outOfTouchRule([person("a", 9, 7, false)], ctx())[0].body).toContain("haven't logged");
  });
});

describe("focusCountRule", () => {
  it("is quiet with exactly one project in focus or no active projects", () => {
    expect(focusCountRule(1, 4, ctx())).toEqual([]);
    expect(focusCountRule(0, 0, ctx())).toEqual([]);
  });

  it("warns once a week when none or several are in focus", () => {
    expect(focusCountRule(0, 2, ctx())[0]).toMatchObject({
      kind: "focus_count",
      dedupeKey: "focus_count:2026-12-07",
      title: "No project is in Focus now",
      linkUrl: "/projects",
    });
    expect(focusCountRule(3, 5, ctx())[0].body).toContain("3 projects are in Focus now");
  });
});

describe("focusEndedRule", () => {
  it("fires only after day 90", () => {
    expect(focusEndedRule(null, ctx())).toEqual([]);
    expect(focusEndedRule({ id: "f1", endDate: "2026-12-12" }, ctx())).toEqual([]);
    const [n] = focusEndedRule({ id: "f1", endDate: "2026-12-11" }, ctx());
    expect(n).toMatchObject({ kind: "focus_ended", dedupeKey: "focus_ended:f1", severity: "WARN" });
  });
});

describe("visionDateRule", () => {
  it("nudges once per stage: within 7 days, then passed", () => {
    const rows = [
      { id: "none", targetDate: null },
      { id: "far", targetDate: "2026-12-20" },
      { id: "soon", targetDate: "2026-12-19" },
      { id: "today", targetDate: "2026-12-12" },
      { id: "gone", targetDate: "2026-12-11" },
    ];
    const out = visionDateRule(rows, ctx());
    expect(out.map((n) => [n.dedupeKey, n.severity])).toEqual([
      ["vision_date:soon:2026-12-19:soon", "INFO"],
      ["vision_date:today:2026-12-12:soon", "INFO"],
      ["vision_date:gone:2026-12-11:passed", "WARN"],
    ]);
    expect(out[1]!.body).toContain("today");
    expect(out[0]!.body).toContain("in 7 days");
  });
});

describe("voucherExpiryRule", () => {
  const row = (id: string, date: string) => ({ id, title: "Cloud cert", pillarId: "p1", date });
  it("alerts within 30 days, warning in the last week", () => {
    const out = voucherExpiryRule(
      [
        row("far", "2027-01-12"),
        row("in30", "2027-01-11"),
        row("in7", "2026-12-19"),
        row("gone", "2026-12-11"),
      ],
      ctx(),
    );
    expect(out.map((n) => [n.dedupeKey, n.severity])).toEqual([
      ["voucher_expiry:in30:2027-01-11", "INFO"],
      ["voucher_expiry:in7:2026-12-19", "WARN"],
    ]);
    expect(out[0]).toMatchObject({
      pillarId: "p1",
      linkUrl: "/learning",
      entityType: "learning_item",
    });
    expect(out[0]!.expiresAt).toEqual(new Date("2027-01-11T18:30:00Z"));
  });
});

describe("examDateRule", () => {
  const row = (id: string, date: string) => ({ id, title: "Cloud cert", pillarId: null, date });
  it("alerts within 14 days, warning in the last 3", () => {
    const out = examDateRule(
      [
        row("far", "2026-12-27"),
        row("in14", "2026-12-26"),
        row("in3", "2026-12-15"),
        row("today", "2026-12-12"),
      ],
      ctx(),
    );
    expect(out.map((n) => [n.dedupeKey, n.severity, n.title])).toEqual([
      ["exam_date:in14:2026-12-26", "INFO", "An exam is coming up"],
      ["exam_date:in3:2026-12-15", "WARN", "An exam is coming up"],
      ["exam_date:today:2026-12-12", "WARN", "An exam is today"],
    ]);
  });
});

describe("inboxWaitingRule", () => {
  it("nudges weekly for 5+ items or one waiting a week", () => {
    expect(inboxWaitingRule({ count: 0, oldestOn: null }, ctx())).toEqual([]);
    expect(inboxWaitingRule({ count: 4, oldestOn: "2026-12-10" }, ctx())).toEqual([]);
    expect(inboxWaitingRule({ count: 5, oldestOn: "2026-12-12" }, ctx())[0]).toMatchObject({
      dedupeKey: "inbox_waiting:2026-12-07",
      linkUrl: "/inbox",
    });
    expect(inboxWaitingRule({ count: 1, oldestOn: "2026-12-05" }, ctx())[0]!.body).toContain(
      "1 item to sort",
    );
  });
});

describe("eveningCloseoutRule", () => {
  const evening = ctx({ minutesIst: 20 * 60 });
  it("after 8 PM, asks to close the day until the One Thing is ticked and the day noted", () => {
    expect(eveningCloseoutRule(null, ctx({ minutesIst: 19 * 60 + 59 }))).toEqual([]);
    expect(eveningCloseoutRule(null, evening)[0]).toMatchObject({
      dedupeKey: "evening_closeout:2026-12-12",
      expiresAt: END_OF_TODAY,
    });
    const open = eveningCloseoutRule(
      { oneThing: "Ship", oneThingDone: false, did: "Lots" },
      evening,
    );
    expect(open[0]!.body).toContain("One Thing");
    expect(
      eveningCloseoutRule({ oneThing: "Ship", oneThingDone: true, did: "Shipped it" }, evening),
    ).toEqual([]);
  });
});
