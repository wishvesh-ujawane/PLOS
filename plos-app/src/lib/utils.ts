import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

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
  // en-CA gives YYYY-MM-DD; the formatter resolves the IST calendar date.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PLOS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Shifts a YYYY-MM-DD by N calendar days, returning YYYY-MM-DD. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Default display format for PLOS dates: DD-MM-YYYY in IST.
 * Pass `opts` to override (e.g. include weekday); when opts are passed the
 * formatter falls through to `en-GB` so callers can request `weekday: "long"`
 * etc. without losing the DD-MM-YYYY convention.
 */
export function formatDate(d: Date | string, opts?: Intl.DateTimeFormatOptions) {
  const date = typeof d === "string" ? new Date(d) : d;
  if (!opts) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: PLOS_TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
      .format(date)
      .replace(/\//g, "-");
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: PLOS_TIMEZONE,
    ...opts,
  }).format(date);
}

/**
 * Full display: "Monday, 15-06-2026" — weekday in IST + DD-MM-YYYY.
 * Use for page headers and prominent "today" labels.
 */
export function formatDateWithWeekday(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: PLOS_TIMEZONE,
    weekday: "long",
  }).format(date);
  return `${weekday}, ${formatDate(date)}`;
}
