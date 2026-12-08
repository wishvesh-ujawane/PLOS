import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import { addDays, todayIst } from "@/lib/dates";

/**
 * The design system's type scale (globals.css `--text-*`) is font sizes, not
 * colours; without this `text-small` would knock out `text-on-accent`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["body", "display", "eyebrow", "heading", "small", "subheading", "title"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Canonical user timezone for PLOS. All "today" computations, date pickers,
 * and date formatting use Asia/Kolkata (+5:30). Database `@db.Date` columns
 * still store UTC midnight — only the UI/AI-facing layer is IST-aware.
 */
export const PLOS_TIMEZONE = "Asia/Kolkata" as const;

/** Returns midnight-UTC of the given date (or now). */
export function toUtcDate(d: Date = new Date()): Date {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
}

/**
 * Today's calendar date in IST, formatted as YYYY-MM-DD. Use this for any
 * "what day is it for the user" question (chat system prompt, due-date
 * defaults, planner day query, journal/health current-day picker default).
 * Never use `new Date().toISOString().slice(0, 10)` for user-facing "today" —
 * that returns UTC and drifts 5h30m every evening for IST users.
 */
export function todayIsoIst(d: Date = new Date()): string {
  return todayIst(d);
}

/** Shifts a YYYY-MM-DD by N calendar days, returning YYYY-MM-DD. */
export function addDaysIso(iso: string, days: number): string {
  return addDays(iso, days);
}

/**
 * Returns the English ordinal suffix for a day-of-month number.
 * 1 -> st, 2 -> nd, 3 -> rd, 4..20 -> th, 21 -> st, 22 -> nd, 23 -> rd, etc.
 */
function ordinalSuffix(day: number): string {
  const d = day % 100;
  if (d >= 11 && d <= 13) return "th";
  switch (d % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

/**
 * Default display format for PLOS dates: "15th June, 2026" — ordinal day,
 * full month name, and year, computed in IST. Pass `opts` to override
 * (e.g. add weekday); when opts are passed the formatter falls through to
 * `en-GB` so callers can request `weekday: "long"` etc.
 */
export function formatDate(d: Date | string, opts?: Intl.DateTimeFormatOptions) {
  const date = typeof d === "string" ? new Date(d) : d;
  if (!opts) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: PLOS_TIMEZONE,
      day: "numeric",
      month: "long",
      year: "numeric",
    }).formatToParts(date);
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const year = parts.find((p) => p.type === "year")?.value ?? "";
    return `${day}${ordinalSuffix(Number(day))} ${month}, ${year}`;
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: PLOS_TIMEZONE,
    ...opts,
  }).format(date);
}

/**
 * Full display: "Monday, 15th June 2026" — weekday in IST + ordinal date.
 * Use for page headers and prominent "today" labels.
 */
export function formatDateWithWeekday(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: PLOS_TIMEZONE,
    weekday: "long",
  }).format(date);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PLOS_TIMEZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(date);
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  return `${weekday}, ${day}${ordinalSuffix(Number(day))} ${month} ${year}`;
}

// ─── Finance / IST month helpers (ADL #38) ───────────────────────────────────
// IST is a fixed offset (+05:30, no DST) so we can construct month boundaries
// from a literal "YYYY-MM-01T00:00:00+05:30" string.

export const IST_TZ = "Asia/Kolkata" as const;

function parseMonth(monthYYYYMM: string): { y: number; m: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYYYYMM);
  if (!match) throw new Error(`Invalid month string: ${monthYYYYMM} (expected YYYY-MM)`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) throw new Error(`Invalid month: ${monthYYYYMM}`);
  return { y, m };
}

/** First instant (as a UTC `Date`) of the first day of the given month in IST. */
export function istMonthStart(monthYYYYMM: string): Date {
  const { y, m } = parseMonth(monthYYYYMM);
  return new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00+05:30`);
}

/** First instant (as a UTC `Date`) of the first day of the NEXT month in IST. */
export function istNextMonthStart(monthYYYYMM: string): Date {
  const { y, m } = parseMonth(monthYYYYMM);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return new Date(`${ny}-${String(nm).padStart(2, "0")}-01T00:00:00+05:30`);
}

/** Current month in IST as "YYYY-MM". */
export function istCurrentMonth(d: Date = new Date()): string {
  // todayIsoIst returns YYYY-MM-DD in IST; slice the month portion.
  return todayIsoIst(d).slice(0, 7);
}

/**
 * UTC midnight of the first day of the given month, for storage in a Prisma
 * `@db.Date` column. We deliberately build a UTC Date (not an IST instant)
 * so Postgres `DATE` stores the intended calendar date with no TZ drift.
 */
export function utcMonthStartDate(monthYYYYMM: string): Date {
  const { y, m } = parseMonth(monthYYYYMM);
  return new Date(Date.UTC(y, m - 1, 1));
}

/** Format a Prisma `@db.Date` Date as "YYYY-MM-DD" (UTC parts). */
export function formatYmdUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}
