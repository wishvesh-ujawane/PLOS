import { addDays, diffDays, weekStart } from "@/lib/dates";
import { nextOccurrence } from "@/lib/relations";

/**
 * Success criteria (PRD §16, IMPLEMENTATION-PLAN 14.8). Pure: the service
 * gathers the facts and this turns them into one row per metric.
 *
 * The evaluation runs for the first 8 weeks after go-live, from the day the
 * account was created. Day counts (Board, check-ins, workouts, planning) use
 * 7-day weeks from that day; reviews and business KPIs use the 8 calendar
 * weeks (Monday to Sunday) whose Sunday falls in the window. Only finished
 * weeks are judged; the current week shows its progress so far.
 */
export const EVALUATION_WEEKS = 8;
const WINDOW_DAYS = EVALUATION_WEEKS * 7;
const MONEY_TOLERANCE_PAISE = 100;

export const METRIC_KEYS = [
  "board_days",
  "checkins",
  "reviews",
  "ai_suggestions",
  "tier1_undone",
  "memories_approved",
  "pillar_coverage",
  "finance_totals",
  "finance_reimport",
  "business_kpis",
  "workouts",
  "key_date_reminders",
  "board_speed",
  "privacy",
  "regressions",
  "planning_days",
  "planner_duplicates",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

/** NO_DATA: nothing to judge yet; OUTSIDE: measured outside the app (CI, review, speed tooling). */
export type MetricStatus = "ON_TARGET" | "BELOW" | "NO_DATA" | "OUTSIDE";

export interface WeekFigure {
  /** 1-based. */
  week: number;
  start: string;
  value: number;
  /** The week has ended (it's judged); otherwise the value is "so far". */
  complete: boolean;
}

export interface Metric {
  key: MetricKey;
  status: MetricStatus;
  /** Headline count (weeks met, items done, mismatches…), or null when measured outside. */
  value: number | null;
  total: number | null;
  weeks?: WeekFigure[];
  /** Names of the pillars still without an active goal or habit (pillar_coverage only). */
  missing?: string[];
}

export interface EvaluationWindow {
  start: string;
  end: string;
  today: string;
  /** The current week (1–8), or null once the 8 weeks are over. */
  week: number | null;
  finished: boolean;
}

export function evaluationWindow(start: string, today: string): EvaluationWindow {
  const end = addDays(start, WINDOW_DAYS - 1);
  const finished = today > end;
  const week = finished ? null : Math.max(0, Math.floor(diffDays(start, today) / 7)) + 1;
  return { start, end, today, week, finished };
}

/** The last day that counts: today, or the window's last day once it's over. */
const asOf = (w: EvaluationWindow) => (w.finished ? w.end : w.today);

/** Days in each started 7-day week that appear in `days`. */
export function dayWeeks(w: EvaluationWindow, days: ReadonlySet<string>): WeekFigure[] {
  const out: WeekFigure[] = [];
  for (let i = 0; i < EVALUATION_WEEKS; i += 1) {
    const start = addDays(w.start, i * 7);
    if (start > w.today) break;
    const end = addDays(start, 6);
    let value = 0;
    for (let d = start; d <= end && d <= w.today; d = addDays(d, 1)) {
      if (days.has(d)) value += 1;
    }
    out.push({ week: i + 1, start, value, complete: end < w.today });
  }
  return out;
}

/** "At least `min` days, every week" (Board, check-ins, planning). */
export function everyWeek(key: MetricKey, weeks: WeekFigure[], min: number): Metric {
  const judged = weeks.filter((x) => x.complete);
  const met = judged.filter((x) => x.value >= min).length;
  return {
    key,
    status: judged.length === 0 ? "NO_DATA" : met === judged.length ? "ON_TARGET" : "BELOW",
    value: met,
    total: judged.length,
    weeks,
  };
}

/** "At least `minWeeks` of the 8 weeks with `minDays` days" (workouts): on target while still reachable. */
export function weeksOutOfEight(
  key: MetricKey,
  weeks: WeekFigure[],
  minDays: number,
  minWeeks: number,
): Metric {
  const judged = weeks.filter((x) => x.complete);
  const met = judged.filter((x) => x.value >= minDays).length;
  const missed = judged.length - met;
  return {
    key,
    status:
      judged.length === 0
        ? "NO_DATA"
        : missed <= EVALUATION_WEEKS - minWeeks
          ? "ON_TARGET"
          : "BELOW",
    value: met,
    total: judged.length,
    weeks,
  };
}

/** Mondays of the calendar weeks whose Sunday is in the window and has passed. */
export function dueCalendarWeeks(w: EvaluationWindow): string[] {
  const out: string[] = [];
  for (let monday = weekStart(w.start); ; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    if (sunday > w.end || sunday >= w.today) break;
    if (sunday >= w.start) out.push(monday);
  }
  return out;
}

/** A weekly review finalised for every due week (Monday = `reviews.week_start`). */
export function reviewsMetric(w: EvaluationWindow, finalWeeks: ReadonlySet<string>): Metric {
  const due = dueCalendarWeeks(w);
  const done = due.filter((m) => finalWeeks.has(m)).length;
  return {
    key: "reviews",
    status: due.length === 0 ? "NO_DATA" : done === due.length ? "ON_TARGET" : "BELOW",
    value: done,
    total: due.length,
  };
}

export interface BusinessFact {
  id: string;
  createdOn: string;
}

/** Every active business has a KPI entry for every due week (`${businessId}:${monday}`). */
export function businessKpisMetric(
  w: EvaluationWindow,
  businesses: readonly BusinessFact[],
  updated: ReadonlySet<string>,
): Metric {
  let total = 0;
  let value = 0;
  for (const monday of dueCalendarWeeks(w)) {
    const sunday = addDays(monday, 6);
    for (const b of businesses) {
      if (b.createdOn > sunday) continue;
      total += 1;
      if (updated.has(`${b.id}:${monday}`)) value += 1;
    }
  }
  return {
    key: "business_kpis",
    status: total === 0 ? "NO_DATA" : value === total ? "ON_TARGET" : "BELOW",
    value,
    total,
  };
}

/** A share of items with a floor (`atLeast`) or a ceiling (`atMost`). */
export function ratioMetric(
  key: MetricKey,
  value: number,
  total: number,
  target: { atLeast: number } | { atMost: number },
): Metric {
  if (total === 0) return { key, status: "NO_DATA", value, total };
  const share = value / total;
  const ok = "atLeast" in target ? share >= target.atLeast : share <= target.atMost;
  return { key, status: ok ? "ON_TARGET" : "BELOW", value, total };
}

/** Counts that must stay at zero (mismatched imports, duplicates). */
export function zeroMetric(key: MetricKey, bad: number, checked: number): Metric {
  if (checked === 0) return { key, status: "NO_DATA", value: bad, total: checked };
  return { key, status: bad === 0 ? "ON_TARGET" : "BELOW", value: bad, total: checked };
}

export function pillarCoverageMetric(
  pillars: ReadonlyArray<{ name: string; covered: boolean }>,
): Metric {
  const missing = pillars.filter((p) => !p.covered).map((p) => p.name);
  const value = pillars.length - missing.length;
  return {
    key: "pillar_coverage",
    status: pillars.length === 0 ? "NO_DATA" : missing.length === 0 ? "ON_TARGET" : "BELOW",
    value,
    total: pillars.length,
    missing,
  };
}

/** Imported totals match the file: the stored transactions add up to the batch total within ₹1. */
export function financeTotalsMetric(
  batches: ReadonlyArray<{ fileTotal: string[]; storedTotal: string | null }>,
): Metric {
  const paise = (s: string | null) => Math.round(Number(s ?? "0") * 100);
  const bad = batches.filter((b) => {
    const file = b.fileTotal.reduce((sum, s) => sum + paise(s), 0);
    return Math.abs(file - paise(b.storedTotal)) > MONEY_TOLERANCE_PAISE;
  }).length;
  return zeroMetric("finance_totals", bad, batches.length);
}

/**
 * Re-importing the same file adds nothing: of the files applied in the window
 * that had been applied before, how many still added rows.
 */
export function reimportMetric(
  w: EvaluationWindow,
  batches: ReadonlyArray<{
    contentHash: string;
    appliedOn: string;
    appliedAt: string;
    newCount: number;
  }>,
): Metric {
  const seen = new Set<string>();
  let checked = 0;
  let bad = 0;
  for (const b of [...batches].sort((a, b) => a.appliedAt.localeCompare(b.appliedAt))) {
    if (seen.has(b.contentHash) && b.appliedOn >= w.start && b.appliedOn <= asOf(w)) {
      checked += 1;
      if (b.newCount > 0) bad += 1;
    }
    seen.add(b.contentHash);
  }
  return zeroMetric("finance_reimport", bad, checked);
}

/** Planner syncs in the window that stored the same content as the snapshot before them. */
export function plannerDuplicatesMetric(
  w: EvaluationWindow,
  snapshots: ReadonlyArray<{ contentHash: string; createdOn: string; createdAt: string }>,
): Metric {
  const ordered = [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let checked = 0;
  let bad = 0;
  ordered.forEach((s, i) => {
    if (s.createdOn < w.start || s.createdOn > asOf(w)) return;
    checked += 1;
    if (i > 0 && ordered[i - 1]!.contentHash === s.contentHash) bad += 1;
  });
  return zeroMetric("planner_duplicates", bad, checked);
}

export interface KeyDateFact {
  date: string;
  repeatsYearly: boolean;
  leadDays: readonly number[];
  createdOn: string;
}

/**
 * Key dates in the window (up to today) with a key-date reminder sent on one of
 * their lead days. A date counts only if it existed on at least one lead day.
 */
export function keyDateRemindersMetric(
  w: EvaluationWindow,
  keyDates: readonly KeyDateFact[],
  sentDays: ReadonlySet<string>,
): Metric {
  let total = 0;
  let value = 0;
  const last = asOf(w);
  for (const k of keyDates) {
    const leads = k.leadDays.filter((l) => l > 0);
    let from = w.start;
    for (;;) {
      const on = nextOccurrence(k.date, k.repeatsYearly, from);
      if (!on || on > last) break;
      const leadDaysOn = leads.map((l) => addDays(on, -l));
      if (leadDaysOn.some((d) => d >= k.createdOn)) {
        total += 1;
        if (leadDaysOn.some((d) => sentDays.has(d))) value += 1;
      }
      from = addDays(on, 1);
    }
  }
  return {
    key: "key_date_reminders",
    status: total === 0 ? "NO_DATA" : value === total ? "ON_TARGET" : "BELOW",
    value,
    total,
  };
}

/** Measured outside the app: speed tooling, the privacy test + review, CI. */
export function outsideMetric(key: MetricKey): Metric {
  return { key, status: "OUTSIDE", value: null, total: null };
}
