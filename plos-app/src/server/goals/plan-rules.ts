import { addDays, formatDay, formatMinutes, isIsoDate } from "@/lib/dates";
import { isoWeekday, weekdaysLabel } from "@/lib/habits";

/**
 * Goal plan rules (R2a, PRD FR-GOL-04). Pure: turns the AI's (or the
 * fallback's) plan into approval items. Drops what the goal already has,
 * keeps within the limits, dates repeating tasks from tomorrow and keeps
 * milestones between tomorrow and the target date.
 */
export const PLAN_LIMITS = { criteria: 5, repeating: 3, habits: 2, milestones: 5 } as const;
/** Milestones of a goal without a target date stay within a year. */
export const PLAN_LOOKAHEAD_DAYS = 365;

const WEEKDAY_LONG = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export interface GoalPlanFacts {
  goalId: string;
  title: string;
  description: string | null;
  pillarKey: string | null;
  pillarName: string | null;
  horizon: string;
  targetDate: string | null;
  progress: number;
  today: string;
  criteria: string[];
  openTasks: string[];
  habits: Array<{ title: string; when: string }>;
}

export interface RawGoalPlan {
  criteria: string[];
  repeating: Array<{
    title: string;
    repeat: "DAILY" | "WEEKLY";
    weekday: number | null;
    estimateMin: number;
    reason: string;
  }>;
  habits: Array<{
    title: string;
    details: string | null;
    daysOfWeek: number[];
    timeMin: number | null;
    minutes: number | null;
    reason: string;
  }>;
  milestones: Array<{
    title: string;
    dueDate: string;
    estimateMin: number | null;
    reason: string;
  }>;
}

export interface PlannedItem {
  type: "goal_criterion.create" | "task.create" | "habit.create";
  payload: Record<string, unknown>;
  reason: string;
}

const key = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** The first day after `today` that falls on an ISO weekday (1 = Monday). */
export function nextWeekday(today: string, weekday: number): string {
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i);
    if (isoWeekday(day) === weekday) return day;
  }
  return addDays(today, 7);
}

export function sanitizePlan(
  raw: RawGoalPlan,
  facts: GoalPlanFacts,
  maxCriteria: number,
): PlannedItem[] {
  const seen = new Set(
    [...facts.criteria, ...facts.openTasks, ...facts.habits.map((h) => h.title)].map(key),
  );
  const fresh = (title: string) => {
    const k = key(title);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  const items: PlannedItem[] = [];
  const tomorrow = addDays(facts.today, 1);

  const criteriaRoom = Math.max(
    0,
    Math.min(PLAN_LIMITS.criteria, maxCriteria - facts.criteria.length),
  );
  for (const title of raw.criteria.filter(fresh).slice(0, criteriaRoom)) {
    items.push({
      type: "goal_criterion.create",
      payload: { goalId: facts.goalId, title },
      reason: "A clear sign the goal is done.",
    });
  }

  for (const r of raw.repeating.filter((r) => fresh(r.title)).slice(0, PLAN_LIMITS.repeating)) {
    const weekday = r.weekday ?? isoWeekday(tomorrow);
    const dueDate = r.repeat === "DAILY" ? tomorrow : nextWeekday(facts.today, weekday);
    const cadence = r.repeat === "DAILY" ? "Every day" : `Every ${WEEKDAY_LONG[weekday - 1]}`;
    items.push({
      type: "task.create",
      payload: {
        title: r.title,
        goalId: facts.goalId,
        repeatRule: r.repeat,
        dueDate,
        estimateMin: r.estimateMin,
      },
      reason: `${cadence}, about ${r.estimateMin} minutes. ${r.reason}`,
    });
  }

  for (const h of raw.habits.filter((h) => fresh(h.title)).slice(0, PLAN_LIMITS.habits)) {
    const days = [...new Set(h.daysOfWeek.filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b);
    const when = [
      weekdaysLabel(days) || "Every day",
      h.timeMin !== null ? `at ${formatMinutes(h.timeMin)}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    items.push({
      type: "habit.create",
      payload: {
        title: h.title,
        ...(h.details ? { details: h.details } : {}),
        ...(facts.pillarKey ? { pillarKey: facts.pillarKey } : {}),
        daysOfWeek: days,
        ...(h.timeMin !== null ? { timeMin: h.timeMin } : {}),
        ...(h.minutes ? { minutes: h.minutes } : {}),
      },
      reason: `${when}. ${h.reason}`,
    });
  }

  const last = facts.targetDate ?? addDays(facts.today, PLAN_LOOKAHEAD_DAYS);
  const milestones = raw.milestones
    .filter((m) => isIsoDate(m.dueDate) && m.dueDate > facts.today && m.dueDate <= last)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .filter((m) => fresh(m.title))
    .slice(0, PLAN_LIMITS.milestones);
  for (const m of milestones) {
    items.push({
      type: "task.create",
      payload: {
        title: m.title,
        goalId: facts.goalId,
        dueDate: m.dueDate,
        ...(m.estimateMin ? { estimateMin: m.estimateMin } : {}),
      },
      reason: `By ${formatDay(m.dueDate, { today: facts.today })}. ${m.reason}`,
    });
  }
  return items;
}
