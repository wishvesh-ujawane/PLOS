import type { Severity } from "@/generated/prisma/client";
import { addDays, diffDays, istDayRange, weekStart } from "@/lib/dates";

/**
 * Pure nudge rules (PRD §8.6). Each takes rows loaded by its detector and
 * returns drafts, so the rules are unit-tested without a database. Titles stay
 * neutral (DATABASE §9.5): no names, amounts, health values or note text.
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

export interface HabitRow {
  id: string;
  title: string;
  /** IST calendar days with a completed log (any order). */
  doneDays: string[];
}

/** Count of consecutive done days ending yesterday. */
export function streakEndingYesterday(doneDays: string[], today: string): number {
  const done = new Set(doneDays);
  let streak = 0;
  for (let day = addDays(today, -1); done.has(day); day = addDays(day, -1)) streak++;
  return streak;
}

/** From 6 PM IST: habits with a 3+ day streak and no check-in today. One per habit per day. */
export function brokenStreakRule(habits: HabitRow[], ctx: DetectorContext): NudgeDraft[] {
  if (ctx.minutesIst < STREAK_CHECK_FROM_MINUTES) return [];
  const drafts: NudgeDraft[] = [];
  for (const h of habits) {
    if (h.doneDays.includes(ctx.today)) continue;
    const streak = streakEndingYesterday(h.doneDays, ctx.today);
    if (streak < STREAK_MIN_DAYS) continue;
    drafts.push({
      kind: "broken_streak",
      dedupeKey: `broken_streak:${h.id}:${ctx.today}`,
      severity: "WARN",
      title: "A streak is at risk",
      body: `"${h.title}" has a ${streak}-day streak. A quick check-in today keeps it going.`,
      linkUrl: "/habits",
      entityType: "habit",
      entityId: h.id,
      expiresAt: endOfToday(ctx),
    });
  }
  return drafts;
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
  priorityCount: number;
  blockCount: number;
}

/** Today has no top priorities and no time blocks. */
export function emptyPlanRule(plan: PlanState, ctx: DetectorContext): NudgeDraft[] {
  if (plan.priorityCount > 0 || plan.blockCount > 0) return [];
  return [
    {
      kind: "empty_plan",
      dedupeKey: `empty_plan:${ctx.today}`,
      severity: "INFO",
      title: "Today has no plan yet",
      body: "No top priorities and no time blocks for today. Two minutes to pick your top three will help.",
      linkUrl: "/planning",
      entityType: "plan",
      entityId: null,
      expiresAt: endOfToday(ctx),
    },
  ];
}
