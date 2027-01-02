import { diffDays } from "./dates";
import type { Priority } from "./tasks";

/**
 * Key-date, reach-out and promise rules (PRD §7.12, DATABASE §6.4–6.6). Pure and
 * client-safe: the API, the Relations page and the phone use the same answers.
 */
function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The month-day of `date` in `year`; 29 Feb falls on 28 Feb in other years. */
function inYear(date: string, year: number): string {
  let monthDay = date.slice(5);
  if (monthDay === "02-29" && !isLeapYear(year)) monthDay = "02-28";
  return `${String(year).padStart(4, "0")}-${monthDay}`;
}

/**
 * The next day (today or later) a key date falls on, or null for a one-off date
 * that has passed. A yearly date never occurs before its first year.
 */
export function nextOccurrence(date: string, repeatsYearly: boolean, today: string): string | null {
  if (!repeatsYearly) return date >= today ? date : null;
  let year = Math.max(Number(today.slice(0, 4)), Number(date.slice(0, 4)));
  let candidate = inYear(date, year);
  if (candidate < today) {
    year += 1;
    candidate = inYear(date, year);
  }
  return candidate;
}

/** How many kept promises a person's page shows (FR-REL-06). */
export const KEPT_PROMISES_SHOWN = 5;

/** What ordering needs to know about a promise: a task that belongs to a person. */
export interface PromiseFacts {
  id: string;
  priority: Priority;
  dueDate: string | null;
  plannedFor: string | null;
  completedAt: string | null;
  createdAt: string;
}

/** The day a promise is for: its due date, else a plan that hasn't passed (as on the task lists). */
export function promiseDay(
  promise: Pick<PromiseFacts, "dueDate" | "plannedFor">,
  today: string,
): string | null {
  const { dueDate, plannedFor } = promise;
  return dueDate ?? (plannedFor !== null && plannedFor >= today ? plannedFor : null);
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A person's promises: the open ones soonest first (no day last, then by priority),
 * and the last few that were kept, newest first. `stillOpen` names ones just ticked,
 * which keep their place for the undo window (DESIGN §8.4).
 */
export function splitPromises<T extends PromiseFacts>(
  promises: readonly T[],
  today: string,
  stillOpen: ReadonlySet<string> = new Set(),
): { open: T[]; kept: T[] } {
  const isOpen = (p: T) => p.completedAt === null || stillOpen.has(p.id);
  const open = promises.filter(isOpen).sort((a, b) => {
    const days = compare(promiseDay(a, today) ?? "9999", promiseDay(b, today) ?? "9999");
    return (
      days ||
      compare(a.priority, b.priority) ||
      compare(a.createdAt, b.createdAt) ||
      compare(a.id, b.id)
    );
  });
  const kept = promises
    .filter((p) => !isOpen(p))
    .sort((a, b) => compare(b.completedAt!, a.completedAt!) || compare(b.id, a.id))
    .slice(0, KEPT_PROMISES_SHOWN);
  return { open, kept };
}

export function openPromisesText(count: number): string {
  return count === 1 ? "1 open promise" : `${count} open promises`;
}

export interface ReachOut {
  /** Days since the last contact, or since the person was added when there's none. */
  daysSince: number;
  dueToReachOut: boolean;
}

/** Due once the days since the last contact (or since adding them) reach the target frequency. */
export function reachOutStatus(
  person: { contactEveryDays: number | null; archived: boolean; addedOn: string },
  lastContactOn: string | null,
  today: string,
): ReachOut {
  const daysSince = Math.max(0, diffDays(lastContactOn ?? person.addedOn, today));
  const dueToReachOut =
    !person.archived && person.contactEveryDays !== null && daysSince >= person.contactEveryDays;
  return { daysSince, dueToReachOut };
}
