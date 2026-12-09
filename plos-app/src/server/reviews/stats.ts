import "server-only";
import type { PillarKey } from "@/generated/prisma/client";
import { formatMoneyRounded, toPaise } from "@/lib/money";
import { PILLARS } from "@/lib/pillars";
import { weekEndOf } from "@/lib/reviews";
import { rangeFinance } from "@/server/finance/service";
import { habitRangeStats } from "@/server/habits/service";
import { rangeHealth } from "@/server/health/service";
import { listEntries } from "@/server/journal/service";
import { listPillars } from "@/server/pillars/service";
import { taskRangeSummary } from "@/server/tasks/service";

/**
 * Rule-based numbers for a review week (PRD FR-REV-02, FR-REV-05). They are
 * computed on every read, never stored, and are all the review needs when the
 * AI is off. Days after today aren't counted yet.
 */
const TITLE_LIMIT = 10;

export type MetricKind = "count" | "number" | "percent" | "money";

export interface WeekMetric {
  key: string;
  label: string;
  value: string;
  kind: MetricKind;
}

export interface WeekSource {
  label: string;
  href: string;
}

export interface PillarWeekStats {
  pillarId: string;
  pillarKey: PillarKey;
  tasksDone: number;
  tasksSlipped: number;
  habitsDone: number;
  habitsDue: number;
  metrics: WeekMetric[];
  doneTitles: string[];
  slippedTitles: string[];
  sources: WeekSource[];
}

export interface WeekStats {
  weekStart: string;
  weekEnd: string;
  /** Last day counted: the week's Sunday, or today while the week is running. */
  through: string;
  overall: {
    tasksDone: number;
    tasksSlipped: number;
    habitsDone: number;
    habitsDue: number;
    oneThingSet: number;
    oneThingDone: number;
    journalDays: number;
  };
  pillars: PillarWeekStats[];
}

export interface PillarExtra {
  metrics: WeekMetric[];
  sources: WeekSource[];
}

/** Module numbers per pillar. */
export type PillarExtras = Partial<Record<PillarKey, PillarExtra>>;

async function financeExtras(userId: string, from: string, to: string): Promise<PillarExtras> {
  const f = await rangeFinance(userId, from, to);
  const metrics: WeekMetric[] = [
    { key: "spend", label: "Spent this week", value: f.spend, kind: "money" },
    { key: "income", label: "Income this week", value: f.income, kind: "money" },
  ];
  if (f.monthPlanned !== null && toPaise(f.monthPlanned) > 0) {
    const pct = Math.round((toPaise(f.monthSpend) / toPaise(f.monthPlanned)) * 100);
    metrics.push({
      key: "budget_used",
      label: "Month budget used",
      value: String(pct),
      kind: "percent",
    });
  }
  return {
    FINANCE: {
      metrics,
      sources: [
        { label: "Transactions", href: "/finance?tab=transactions" },
        { label: "Budgets", href: "/finance?tab=budgets" },
      ],
    },
  };
}

/** Health averages for the week (FR-REV-02); nothing when nothing was logged. */
async function healthExtras(userId: string, from: string, to: string): Promise<PillarExtras> {
  const h = await rangeHealth(userId, from, to);
  if (h.checkInDays === 0) return {};
  const metrics: WeekMetric[] = [
    { key: "check_in_days", label: "Check-in days", value: String(h.checkInDays), kind: "count" },
    { key: "workout_days", label: "Workout days", value: String(h.workoutDays), kind: "count" },
  ];
  if (h.sleepAverage !== null) {
    metrics.push({
      key: "sleep_average",
      label: "Average sleep (hrs)",
      value: String(h.sleepAverage),
      kind: "number",
    });
  }
  if (h.stepsAverage !== null) {
    metrics.push({
      key: "steps_average",
      label: "Average steps",
      value: String(Math.round(h.stepsAverage)),
      kind: "count",
    });
  }
  return { HEALTH: { metrics, sources: [{ label: "Health", href: "/health" }] } };
}

/** Every module's extras for the range, merged per pillar. */
async function moduleExtras(userId: string, from: string, to: string): Promise<PillarExtras> {
  const parts = await Promise.all([
    financeExtras(userId, from, to),
    healthExtras(userId, from, to),
  ]);
  const merged: PillarExtras = {};
  for (const part of parts) {
    for (const [key, extra] of Object.entries(part) as Array<[PillarKey, PillarExtra]>) {
      const current = merged[key] ?? { metrics: [], sources: [] };
      merged[key] = {
        metrics: [...current.metrics, ...extra.metrics],
        sources: [...current.sources, ...extra.sources],
      };
    }
  }
  return merged;
}

export async function weekStats(userId: string, start: string, today: string): Promise<WeekStats> {
  const weekEnd = weekEndOf(start);
  const through = today < weekEnd ? today : weekEnd;
  const [pillars, tasks, habits, entries, extras] = await Promise.all([
    listPillars(userId),
    taskRangeSummary(userId, start, through),
    habitRangeStats(userId, start, through),
    through >= start ? listEntries(userId, start, through) : Promise.resolve([]),
    moduleExtras(userId, start, through),
  ]);

  const byPillar = <T extends { pillarId: string | null }>(rows: T[], id: string) =>
    rows.filter((r) => r.pillarId === id);
  const sum = (rows: Array<{ done: number; due: number }>) => ({
    done: rows.reduce((n, r) => n + r.done, 0),
    due: rows.reduce((n, r) => n + r.due, 0),
  });
  const allHabits = sum(habits);

  return {
    weekStart: start,
    weekEnd,
    through,
    overall: {
      tasksDone: tasks.done.length,
      tasksSlipped: tasks.slipped.length,
      habitsDone: allHabits.done,
      habitsDue: allHabits.due,
      oneThingSet: entries.filter((e) => e.oneThing).length,
      oneThingDone: entries.filter((e) => e.oneThingDone).length,
      journalDays: entries.filter((e) => e.did || e.offTrack).length,
    },
    pillars: pillars.map((p) => {
      const done = byPillar(tasks.done, p.id);
      const slipped = byPillar(tasks.slipped, p.id);
      const h = sum(byPillar(habits, p.id));
      const extra = extras[p.key];
      return {
        pillarId: p.id,
        pillarKey: p.key,
        tasksDone: done.length,
        tasksSlipped: slipped.length,
        habitsDone: h.done,
        habitsDue: h.due,
        metrics: extra?.metrics ?? [],
        doneTitles: done.slice(0, TITLE_LIMIT).map((t) => t.title),
        slippedTitles: slipped.slice(0, TITLE_LIMIT).map((t) => t.title),
        sources: [
          { label: "Pillar", href: `/pillars/${PILLARS[p.key].slug}` },
          ...(done.length + slipped.length > 0 ? [{ label: "Tasks", href: "/tasks" }] : []),
          ...(h.due > 0 ? [{ label: "Habits", href: "/habits" }] : []),
          ...(extra?.sources ?? []),
        ],
      };
    }),
  };
}

/** One line per number for the AI prompt; money is rounded (PRD §8.1). */
export function metricText(m: WeekMetric): string {
  if (m.kind === "money") return `${m.label}: ${formatMoneyRounded(m.value)}`;
  if (m.kind === "percent") return `${m.label}: ${m.value}%`;
  return `${m.label}: ${m.value}`;
}
