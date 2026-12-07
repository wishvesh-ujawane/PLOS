import { diffDays } from "./dates";

/**
 * Key-date and reach-out rules (PRD §7.12, DATABASE §6.4–6.6). Pure and
 * client-safe: the API and the Relations page use the same answers.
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
