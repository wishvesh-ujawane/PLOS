import type { Severity } from "@/generated/prisma/client";
import { diffDays, formatDay, istDayRange, weekStart } from "@/lib/dates";
import { EXAM_ALERT_DAYS, VOUCHER_ALERT_DAYS, daysWithin } from "@/lib/learning";
import { isReviewDue } from "@/lib/reviews";

/**
 * Pure nudge rules (PRD §8.6). Each takes rows loaded by its detector and
 * returns drafts, so the rules are unit-tested without a database. Titles stay
 * neutral (DATABASE §9.5): no names, amounts, health values or note text. The one
 * exception is a decision's review (./decision-rules.ts).
 */
export interface DetectorContext {
  userId: string;
  now: Date;
  /** IST calendar day of `now`. */
  today: string;
  /** Minutes since IST midnight. */
  minutesIst: number;
}

export interface NudgeDraft {
  kind: string;
  /** `kind:entityId[:period]`; a dismissed or acted-on key isn't recreated. */
  dedupeKey: string;
  severity: Severity;
  title: string;
  body: string;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  pillarId?: string | null;
  expiresAt: Date;
}

export const NUDGE_TTL_DAYS = 14;
export const STALE_GOAL_DAYS = 7;
export const STALE_GOAL_LIMIT = 5;
export const STREAK_MIN_DAYS = 3;
export const STREAK_CHECK_FROM_MINUTES = 18 * 60;
export const OVERDUE_MIN_COUNT = 3;
export const OVERDUE_ALERT_COUNT = 5;

function defaultExpiry(ctx: DetectorContext): Date {
  return new Date(ctx.now.getTime() + NUDGE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function endOfToday(ctx: DetectorContext): Date {
  return istDayRange(ctx.today).end;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export interface GoalRow {
  id: string;
  title: string;
  progress: number;
  /** IST calendar day of the last change. */
  lastChangedOn: string;
}

/** Active goals with no change for 7+ days, oldest first, at most 5. One per goal per week. */
export function staleGoalRule(goals: GoalRow[], ctx: DetectorContext): NudgeDraft[] {
  const week = weekStart(ctx.today);
  return goals
    .map((g) => ({ g, days: diffDays(g.lastChangedOn, ctx.today) }))
    .filter(({ days }) => days >= STALE_GOAL_DAYS)
    .sort((a, b) => b.days - a.days)
    .slice(0, STALE_GOAL_LIMIT)
    .map(({ g, days }) => ({
      kind: "stale_goal",
      dedupeKey: `stale_goal:${g.id}:${week}`,
      severity: "WARN",
      title: "A goal has gone quiet",
      body: `No progress on "${g.title}" for ${plural(days, "day")}. It's at ${g.progress}%. What's one small next step?`,
      linkUrl: "/goals",
      entityType: "goal",
      entityId: g.id,
      expiresAt: defaultExpiry(ctx),
    }));
}

export interface GoalCriteriaRow {
  id: string;
  title: string;
  met: number;
  total: number;
}

/** FR-GOL-03 (F7): every criterion of an open goal is met, so suggest marking it done. */
export function goalCriteriaMetRule(goals: GoalCriteriaRow[], ctx: DetectorContext): NudgeDraft[] {
  return goals
    .filter((g) => g.total > 0 && g.met >= g.total)
    .map((g) => ({
      kind: "goal_criteria_met",
      dedupeKey: `goal_criteria_met:${g.id}`,
      severity: "INFO",
      title: "Ready to mark a goal done?",
      body: `Every criterion for "${g.title}" is met. Mark the goal done?`,
      linkUrl: "/goals",
      entityType: "goal",
      entityId: g.id,
      expiresAt: defaultExpiry(ctx),
    }));
}

export interface HabitRow {
  id: string;
  title: string;
  /** Streak ending yesterday (`streakBefore`, src/lib/habits.ts). */
  streak: number;
  doneToday: boolean;
  /** False on days the habit's work modes don't cover. */
  dueToday: boolean;
}

/** From 6 PM IST: habits due today with a 3+ day streak and no check-in yet. One per habit per day. */
export function brokenStreakRule(habits: HabitRow[], ctx: DetectorContext): NudgeDraft[] {
  if (ctx.minutesIst < STREAK_CHECK_FROM_MINUTES) return [];
  return habits
    .filter((h) => h.dueToday && !h.doneToday && h.streak >= STREAK_MIN_DAYS)
    .map((h) => ({
      kind: "broken_streak",
      dedupeKey: `broken_streak:${h.id}:${ctx.today}`,
      severity: "WARN",
      title: "A streak is at risk",
      body: `"${h.title}" has a ${h.streak}-day streak. A quick check-in today keeps it going.`,
      linkUrl: "/habits",
      entityType: "habit",
      entityId: h.id,
      expiresAt: endOfToday(ctx),
    }));
}
/** Three or more overdue P1/P2 tasks: one roll-up per day (alert from five). */
export function overdueTasksRule(count: number, ctx: DetectorContext): NudgeDraft[] {
  if (count < OVERDUE_MIN_COUNT) return [];
  return [
    {
      kind: "overdue_tasks",
      dedupeKey: `overdue_tasks:${ctx.today}`,
      severity: count >= OVERDUE_ALERT_COUNT ? "ALERT" : "WARN",
      title: "High-priority tasks are overdue",
      body: `${count} P1/P2 tasks are past the due date. Reschedule, drop or do one now.`,
      linkUrl: "/tasks?view=OVERDUE",
      entityType: "task",
      entityId: null,
      expiresAt: endOfToday(ctx),
    },
  ];
}

export interface PlanState {
  /** "Plan your day" finished or skipped today (FR-PLN-10). */
  started: boolean;
}

/** Today hasn't been planned yet: points to "Plan your day". */
export function emptyPlanRule(plan: PlanState, ctx: DetectorContext): NudgeDraft[] {
  if (plan.started) return [];
  return [
    {
      kind: "empty_plan",
      dedupeKey: `empty_plan:${ctx.today}`,
      severity: "INFO",
      title: "Plan your day",
      body: "Two minutes: confirm the day, pick your One Thing and give today's tasks a time.",
      linkUrl: "/today",
      entityType: "plan",
      entityId: null,
      expiresAt: endOfToday(ctx),
    },
  ];
}
export interface KeyDateRow {
  id: string;
  title: string;
  personId: string | null;
  /** From `nextOccurrence` (src/lib/relations.ts); null when a one-off date has passed. */
  nextOccurrence: string | null;
  leadDays: number[];
}

/** The reminder stage a date is in: the smallest lead time that covers it, or null. */
export function keyDateStage(daysAway: number, leadDays: number[]): number | null {
  const covering = leadDays.filter((lead) => daysAway <= lead);
  return daysAway < 0 || covering.length === 0 ? null : Math.min(...covering);
}

function whenText(daysAway: number): string {
  if (daysAway === 0) return "today";
  if (daysAway === 1) return "tomorrow";
  return `in ${daysAway} days`;
}

/**
 * Key date approaching (PRD J8, §8.6): one nudge per reminder stage (by default
 * 14, 7 and 1 days before), so dismissing the 14-day one still brings the 7-day one.
 */
export function keyDateRule(
  rows: KeyDateRow[],
  ctx: DetectorContext,
  pillarId: string | null = null,
): NudgeDraft[] {
  return rows.flatMap((k) => {
    if (!k.nextOccurrence) return [];
    const daysAway = diffDays(ctx.today, k.nextOccurrence);
    const stage = keyDateStage(daysAway, k.leadDays);
    if (stage === null) return [];
    const draft: NudgeDraft = {
      kind: "key_date",
      dedupeKey: `key_date:${k.id}:${k.nextOccurrence}:${stage}`,
      severity: daysAway <= 1 ? "WARN" : "INFO",
      title: daysAway === 0 ? "A key date is today" : "A key date is coming up",
      body: `${k.title} is ${whenText(daysAway)} (${formatDay(k.nextOccurrence, { weekday: true, today: ctx.today })}). Plan a gift, a call or a visit.`,
      linkUrl: k.personId ? `/relations/${k.personId}` : "/relations",
      entityType: "key_date",
      entityId: k.id,
      pillarId,
      expiresAt: istDayRange(k.nextOccurrence).end,
    };
    return [draft];
  });
}

export const OUT_OF_TOUCH_LIMIT = 5;

export interface PersonReachRow {
  id: string;
  name: string;
  contactEveryDays: number;
  daysSince: number;
  hasContact: boolean;
}

/** Out of touch (PRD FR-REL-05): people past their target frequency, most overdue first, at most 5. */
export function outOfTouchRule(
  people: PersonReachRow[],
  ctx: DetectorContext,
  pillarId: string | null = null,
): NudgeDraft[] {
  const week = weekStart(ctx.today);
  return people
    .filter((p) => p.daysSince >= p.contactEveryDays)
    .sort((a, b) => b.daysSince / b.contactEveryDays - a.daysSince / a.contactEveryDays)
    .slice(0, OUT_OF_TOUCH_LIMIT)
    .map((p) => ({
      kind: "out_of_touch",
      dedupeKey: `out_of_touch:${p.id}:${week}`,
      severity: "INFO",
      title: "Time to catch up with someone",
      body: p.hasContact
        ? `It's been ${plural(p.daysSince, "day")} since you were in touch with ${p.name}. You aim for every ${plural(p.contactEveryDays, "day")}.`
        : `You haven't logged being in touch with ${p.name} yet. You aim for every ${plural(p.contactEveryDays, "day")}.`,
      linkUrl: `/relations/${p.id}`,
      entityType: "person",
      entityId: p.id,
      pillarId,
      expiresAt: defaultExpiry(ctx),
    }));
}

/**
 * "Focus now" count (PRD FR-PRJ-02, §8.6): one nudge per week while the count
 * isn't exactly 1, if there are active projects at all.
 */
export function focusCountRule(
  focusCount: number,
  activeCount: number,
  ctx: DetectorContext,
): NudgeDraft[] {
  if (focusCount === 1 || activeCount === 0) return [];
  return [
    {
      kind: "focus_count",
      dedupeKey: `focus_count:${weekStart(ctx.today)}`,
      severity: "WARN",
      title: focusCount === 0 ? "No project is in Focus now" : "Too many projects in Focus now",
      body:
        focusCount === 0
          ? "Pick the one project that matters most right now and move it to Focus now."
          : `${focusCount} projects are in Focus now. Keep just one and park or schedule the rest.`,
      linkUrl: "/projects",
      entityType: "project",
      entityId: null,
      expiresAt: defaultExpiry(ctx),
    },
  ];
}

/** 90-day focus ended (PRD §8.6): one nudge per focus once day 90 has passed. */
export function focusEndedRule(
  focus: { id: string; endDate: string } | null,
  ctx: DetectorContext,
): NudgeDraft[] {
  if (!focus || ctx.today <= focus.endDate) return [];
  return [
    {
      kind: "focus_ended",
      dedupeKey: `focus_ended:${focus.id}`,
      severity: "WARN",
      title: "Your 90-day focus has ended",
      body: "Close it as completed or abandoned, and choose what to focus on next.",
      linkUrl: "/board",
      entityType: "focus",
      entityId: focus.id,
      expiresAt: defaultExpiry(ctx),
    },
  ];
}

export interface VisionRow {
  id: string;
  targetDate: string | null;
}

/** Vision date ≤7 days away or passed (FR-BRD-06): one nudge per stage per date. */
export function visionDateRule(visions: VisionRow[], ctx: DetectorContext): NudgeDraft[] {
  return visions.flatMap((v) => {
    if (!v.targetDate) return [];
    const days = diffDays(ctx.today, v.targetDate);
    const stage = days < 0 ? "passed" : days <= 7 ? "soon" : null;
    if (!stage) return [];
    const draft: NudgeDraft = {
      kind: "vision_date",
      dedupeKey: `vision_date:${v.id}:${v.targetDate}:${stage}`,
      severity: stage === "passed" ? "WARN" : "INFO",
      title: stage === "passed" ? "A vision's date has passed" : "A vision's date is near",
      body:
        stage === "passed"
          ? "Review it: mark it done, give it a new date, or let it go."
          : `It's due ${days === 0 ? "today" : `in ${plural(days, "day")}`}. Is it on track?`,
      linkUrl: "/board",
      entityType: "vision",
      entityId: v.id,
      expiresAt: defaultExpiry(ctx),
    };
    return [draft];
  });
}

export interface LearningDateRow {
  id: string;
  title: string;
  pillarId: string | null;
  /** The voucher expiry or exam date, by rule. */
  date: string;
}

/**
 * Voucher expiring within 30 days (PRD FR-LRN-02). One nudge per item per
 * expiry date; it lapses after the date.
 */
export function voucherExpiryRule(items: LearningDateRow[], ctx: DetectorContext): NudgeDraft[] {
  return items.flatMap((item) => {
    const days = daysWithin(item.date, ctx.today, VOUCHER_ALERT_DAYS);
    if (days === null) return [];
    const draft: NudgeDraft = {
      kind: "voucher_expiry",
      dedupeKey: `voucher_expiry:${item.id}:${item.date}`,
      severity: days <= 7 ? "WARN" : "INFO",
      title: "A voucher expires soon",
      body: `The voucher for ${item.title} expires ${whenText(days)} (${formatDay(item.date, { today: ctx.today })}). Book the exam before then.`,
      linkUrl: "/learning",
      entityType: "learning_item",
      entityId: item.id,
      pillarId: item.pillarId,
      expiresAt: istDayRange(item.date).end,
    };
    return [draft];
  });
}

/** Exam within 14 days (PRD FR-LRN-02). One nudge per item per exam date. */
export function examDateRule(items: LearningDateRow[], ctx: DetectorContext): NudgeDraft[] {
  return items.flatMap((item) => {
    const days = daysWithin(item.date, ctx.today, EXAM_ALERT_DAYS);
    if (days === null) return [];
    const draft: NudgeDraft = {
      kind: "exam_date",
      dedupeKey: `exam_date:${item.id}:${item.date}`,
      severity: days <= 3 ? "WARN" : "INFO",
      title: days === 0 ? "An exam is today" : "An exam is coming up",
      body: `${item.title} is ${whenText(days)} (${formatDay(item.date, { weekday: true, today: ctx.today })}). Plan your revision.`,
      linkUrl: "/learning",
      entityType: "learning_item",
      entityId: item.id,
      pillarId: item.pillarId,
      expiresAt: istDayRange(item.date).end,
    };
    return [draft];
  });
}

export const INBOX_WAITING_COUNT = 5;
export const INBOX_WAITING_DAYS = 7;

/**
 * Inbox waiting (PRD §8.6, FR-INB-03): 5+ new items, or one waiting a week.
 * Once a week; Phase 11 also ties it to the weekly review.
 */
export function inboxWaitingRule(
  inbox: { count: number; oldestOn: string | null },
  ctx: DetectorContext,
): NudgeDraft[] {
  if (inbox.count === 0 || !inbox.oldestOn) return [];
  const age = diffDays(inbox.oldestOn, ctx.today);
  if (inbox.count < INBOX_WAITING_COUNT && age < INBOX_WAITING_DAYS) return [];
  return [
    {
      kind: "inbox_waiting",
      dedupeKey: `inbox_waiting:${weekStart(ctx.today)}`,
      severity: "INFO",
      title: "Your inbox is waiting",
      body: `${plural(inbox.count, "item")} to sort. Turn each into a task or project, park it, or let it go.`,
      linkUrl: "/inbox",
      entityType: null,
      entityId: null,
      expiresAt: defaultExpiry(ctx),
    },
  ];
}

/**
 * Weekly review due (PRD §8.6, FR-REV-01): 7 days after the last finalised
 * review, or on Sundays before the first one. One nudge per week.
 */
export function reviewDueRule(lastFinalisedOn: string | null, ctx: DetectorContext): NudgeDraft[] {
  if (!isReviewDue(lastFinalisedOn, ctx.today)) return [];
  return [
    {
      kind: "review_due",
      dedupeKey: `review_due:${weekStart(ctx.today)}`,
      severity: "INFO",
      title: "Your weekly review is due",
      body: "Ten minutes to look back at the week, rate each pillar and pick next week's focus.",
      linkUrl: "/reviews",
      entityType: null,
      entityId: null,
      expiresAt: defaultExpiry(ctx),
    },
  ];
}

export const CLOSEOUT_FROM_MINUTES = 20 * 60;

/**
 * Evening close-out (FR-BRD-07): after 8 PM, if today's One Thing isn't ticked
 * or "What I did" is empty. It lapses at midnight.
 */
export function eveningCloseoutRule(
  entry: { oneThing: string | null; oneThingDone: boolean; did: string | null } | null,
  ctx: DetectorContext,
): NudgeDraft[] {
  if (ctx.minutesIst < CLOSEOUT_FROM_MINUTES) return [];
  const openOneThing = !!entry?.oneThing && !entry.oneThingDone;
  const noRecap = !entry?.did?.trim();
  if (!openOneThing && !noRecap) return [];
  return [
    {
      kind: "evening_closeout",
      dedupeKey: `evening_closeout:${ctx.today}`,
      severity: "INFO",
      title: "Close out your day",
      body: openOneThing
        ? "Was today's One Thing done? Tick it and note what you did."
        : "Two lines on what you did today keeps tomorrow's plan honest.",
      linkUrl: "/journal",
      entityType: "plan",
      entityId: null,
      expiresAt: endOfToday(ctx),
    },
  ];
}
