/**
 * Calendar maths and date/time display (DESIGN §4.3, DATABASE §2).
 *
 * Calendar days are `YYYY-MM-DD` strings meaning a day in Asia/Kolkata (IST).
 * IST has a fixed +05:30 offset and no DST, so day arithmetic is done on UTC
 * dates without time-zone libraries. Client-safe: no server imports.
 */
export const IST_TIMEZONE = "Asia/Kolkata" as const;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtc(iso: string): Date {
  const match = ISO_DATE.exec(iso);
  if (match) {
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d) {
      return date;
    }
  }
  throw new RangeError(`Invalid calendar date: ${iso}`);
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** True for a real calendar day in `YYYY-MM-DD` form (rejects 2026-02-29). */
export function isIsoDate(value: string): boolean {
  try {
    toUtc(value);
    return true;
  } catch {
    return false;
  }
}

/** The IST calendar day of an instant (default: now). */
export function todayIst(now: Date = new Date()): string {
  return fromUtc(new Date(now.getTime() + IST_OFFSET_MS));
}

/** Minutes since IST midnight (0–1439) of an instant, for "after 6 PM" style rules. */
export function istMinutes(now: Date = new Date()): number {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function addDays(iso: string, days: number): string {
  return fromUtc(new Date(toUtc(iso).getTime() + days * DAY_MS));
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function diffDays(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / DAY_MS);
}

/** Monday of the week containing `iso` (weeks start on Monday). */
export function weekStart(iso: string): string {
  const offset = (toUtc(iso).getUTCDay() + 6) % 7;
  return addDays(iso, -offset);
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function monthEnd(iso: string): string {
  const date = toUtc(iso);
  return fromUtc(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)));
}

/** Adds calendar months, clamping to the last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
  const date = toUtc(iso);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return fromUtc(target);
}

/** Value for a Prisma `@db.Date` column: UTC midnight of the calendar day. */
export function toDbDate(iso: string): Date {
  return toUtc(iso);
}

/** Reads a Prisma `@db.Date` value back as `YYYY-MM-DD`. */
export function fromDbDate(date: Date): string {
  return fromUtc(date);
}

/** Half-open instant range `[start, end)` covering an IST day, for `timestamptz` queries. */
export function istDayRange(iso: string): { start: Date; end: Date } {
  const start = new Date(toUtc(iso).getTime() - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/**
 * Display a calendar day: `6 Dec`, with weekday `Sat, 6 Dec`, and the year
 * only when it isn't the current IST year (`6 Dec 2025`).
 */
export function formatDay(
  iso: string,
  options: { weekday?: boolean; today?: string } = {},
): string {
  const date = toUtc(iso);
  const currentYear = Number((options.today ?? todayIst()).slice(0, 4));
  let text = `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`;
  if (date.getUTCFullYear() !== currentYear) text += ` ${date.getUTCFullYear()}`;
  return options.weekday ? `${WEEKDAYS_SHORT[date.getUTCDay()]}, ${text}` : text;
}

/** A calendar month `YYYY-MM` for display: `Dec 2026`. */
export function formatMonth(month: string): string {
  return `${MONTHS_SHORT[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** "Today", "Tomorrow", "Yesterday", "In 3 days", "2 days ago"; beyond 7 days, `formatDay`. */
export function formatRelativeDay(iso: string, today: string = todayIst()): string {
  const days = diffDays(today, iso);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days <= 7) return `In ${days} days`;
  if (days < -1 && days >= -7) return `${-days} days ago`;
  return formatDay(iso, { today });
}

/** `formatRelativeDay` inside a sentence: "due today", "in 3 days", "9 Jun" (months keep their capital). */
export function relativeDayInText(iso: string, today: string = todayIst()): string {
  const text = formatRelativeDay(iso, today);
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Minutes from midnight (0–1440) as 12-hour time: `6:30 AM`, `12:00 PM`. */
export function formatMinutes(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
    throw new RangeError(`Minutes must be an integer from 0 to 1440: ${minutes}`);
  }
  const wrapped = minutes % 1440;
  const hours24 = Math.floor(wrapped / 60);
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const mins = String(wrapped % 60).padStart(2, "0");
  return `${hours12}:${mins} ${hours24 < 12 ? "AM" : "PM"}`;
}

/** The IST wall-clock time of an instant as 12-hour time. */
export function formatTime(instant: Date): string {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MS);
  return formatMinutes(shifted.getUTCHours() * 60 + shifted.getUTCMinutes());
}
