import { addDays, addMonths, diffDays } from "./dates";

/**
 * Task rules shared by the API and the Tasks page (PRD FR-TSK-01..03,
 * API §7.5). Calendar days are IST `YYYY-MM-DD` strings. Client-safe.
 */
export const TASK_VIEWS = ["TODAY", "WEEK", "OVERDUE", "INBOX", "ALL", "DONE"] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

export const PRIORITIES = ["P1", "P2", "P3", "P4"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const REPEAT_RULES = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type RepeatRule = (typeof REPEAT_RULES)[number];

export const TASK_SOURCES = ["MANUAL", "AI", "IMPORT", "REVIEW"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

/** Days covered by the Week view: today and the next 6 days. */
export const WEEK_DAYS = 7;

/** Repeat step from `from`; months clamp to the month's last day (31 Jan → 28/29 Feb). */
function step(from: string, rule: Exclude<RepeatRule, "NONE">): string {
  switch (rule) {
    case "DAILY":
      return addDays(from, 1);
    case "WEEKLY":
      return addDays(from, 7);
    case "MONTHLY":
      return addMonths(from, 1);
    case "YEARLY":
      return addMonths(from, 12);
  }
}

/**
 * Due date of the next repeat when a task is completed (FR-TSK-03). It steps
 * from the task's own date (due, else planned, else the completion day) and
 * keeps stepping until it is after the completion day, so finishing a
 * long-overdue daily task doesn't create one that is already overdue.
 */
export function nextRepeatDate(
  rule: RepeatRule,
  anchor: string | null,
  completedOn: string,
): string | null {
  if (rule === "NONE") return null;
  let next = step(anchor ?? completedOn, rule);
  for (let i = 0; next <= completedOn && i < 1000; i++) next = step(next, rule);
  return next;
}

export function isOverdue(dueDate: string | null, done: boolean, today: string): boolean {
  return !done && dueDate !== null && dueDate < today;
}

export type DueGroup = "OVERDUE" | "TODAY" | "TOMORROW" | "THIS_WEEK" | "LATER" | "NO_DATE";

export const DUE_GROUP_LABELS: Record<DueGroup, string> = {
  OVERDUE: "Overdue",
  TODAY: "Today",
  TOMORROW: "Tomorrow",
  THIS_WEEK: "This week",
  LATER: "Later",
  NO_DATE: "No date",
};

/**
 * Grouping for open tasks (DESIGN §14.3): by due date, else by the day it's
 * planned for. A plan for a past day has lapsed, so that task has no date.
 */
export function dueGroup(
  dueDate: string | null,
  plannedFor: string | null,
  today: string,
): DueGroup {
  if (dueDate !== null && dueDate < today) return "OVERDUE";
  const day = dueDate ?? (plannedFor !== null && plannedFor >= today ? plannedFor : null);
  if (day === null) return "NO_DATE";
  const days = diffDays(today, day);
  if (days === 0) return "TODAY";
  if (days === 1) return "TOMORROW";
  if (days < WEEK_DAYS) return "THIS_WEEK";
  return "LATER";
}
