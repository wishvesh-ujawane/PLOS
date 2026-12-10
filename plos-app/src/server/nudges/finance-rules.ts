import type { NudgeDraft, DetectorContext } from "./rules";
import { NUDGE_TTL_DAYS } from "./rules";

/**
 * Pure finance nudge rules (PRD §8.6 Finance, FR-FIN-01e, FR-FIN-11). Amounts
 * are paise. Titles and bodies carry no amounts (DATABASE §9.5); percentages
 * and plan line or goal names only.
 */
export const BUDGET_WARN_PCT = 90;
export const STALE_IMPORT_DAYS = 7;
export const STALE_SNAPSHOT_DAYS = 30;
export const SPIKE_FACTOR = 1.5;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** "2026-11" → "November 2026". */
export const monthLabel = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;

const expiry = (ctx: DetectorContext) =>
  new Date(ctx.now.getTime() + NUDGE_TTL_DAYS * 24 * 60 * 60 * 1000);

interface Base {
  pillarId: string | null;
}

const draft = (
  ctx: DetectorContext,
  base: Base,
  d: Omit<NudgeDraft, "expiresAt" | "pillarId" | "entityType" | "entityId"> &
    Partial<Pick<NudgeDraft, "entityType" | "entityId">>,
): NudgeDraft => ({
  entityType: null,
  entityId: null,
  ...d,
  pillarId: base.pillarId,
  expiresAt: expiry(ctx),
});

export interface BudgetRow {
  planLineKey: string;
  name: string;
  section: "INFLOW" | "OUTFLOW";
  plannedPaise: number;
  actualPaise: number;
}

/** Spending lines at 90% or more of plan this month; again at 100% (FR-FIN-11). */
export function budgetLineRule(
  lines: BudgetRow[],
  month: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  return lines
    .filter((l) => l.section === "OUTFLOW" && l.plannedPaise > 0)
    .map((l) => ({ l, pct: Math.floor((l.actualPaise * 100) / l.plannedPaise) }))
    .filter(({ pct }) => pct >= BUDGET_WARN_PCT)
    .map(({ l, pct }) => {
      const over = pct >= 100;
      return draft(ctx, base, {
        kind: "budget_line",
        dedupeKey: `budget_line:${l.planLineKey}:${month}:${over ? 100 : 90}`,
        severity: over ? "ALERT" : "WARN",
        title: over ? "A budget line is over plan" : "A budget line is nearly used",
        body: `"${l.name}" is at ${pct}% of its plan for ${monthLabel(month)}.`,
        linkUrl: "/finance?tab=budgets",
        entityType: "plan_line",
        entityId: l.planLineKey,
      });
    });
}

/** Last month has imported rows but no income at all (FR-FIN-11). */
export function noSalaryRule(
  lastMonth: { month: string; rowCount: number; incomeCount: number },
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  if (lastMonth.rowCount === 0 || lastMonth.incomeCount > 0) return [];
  return [
    draft(ctx, base, {
      kind: "no_salary",
      dedupeKey: `no_salary:${lastMonth.month}`,
      severity: "WARN",
      title: "No salary recorded last month",
      body: `No income was imported for ${monthLabel(lastMonth.month)}. Check that the latest Finance Clarity export is imported.`,
      linkUrl: "/finance/import",
    }),
  ];
}

/**
 * Spending in categories without a plan line: this month so far against the
 * average of the previous three full months (FR-FIN-11).
 */
export function unattributedSpikeRule(
  spend: { month: string; currentPaise: number; previousAveragePaise: number },
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  const { currentPaise, previousAveragePaise } = spend;
  if (previousAveragePaise <= 0 || currentPaise < previousAveragePaise * SPIKE_FACTOR) return [];
  const pct = Math.round((currentPaise * 100) / previousAveragePaise);
  return [
    draft(ctx, base, {
      kind: "unattributed_spike",
      dedupeKey: `unattributed_spike:${spend.month}`,
      severity: "WARN",
      title: "Spending outside your plan is up",
      body: `Spending in categories without a budget line is at ${pct}% of a usual month already. Map those categories to plan lines or check what changed.`,
      linkUrl: "/finance?tab=transactions",
    }),
  ];
}

/** Any `spent` savings correction this month (FR-FIN-01e). */
export function savingsSpentRule(
  spentCount: number,
  month: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  if (spentCount === 0) return [];
  return [
    draft(ctx, base, {
      kind: "savings_spent",
      dedupeKey: `savings_spent:${month}`,
      severity: "ALERT",
      title: "Savings spent or lost without a record",
      body: "Review and log what it was for in Finance Clarity.",
      linkUrl: "/finance?tab=transactions",
    }),
  ];
}

const daysSince = (at: Date, now: Date) => Math.floor((now.getTime() - at.getTime()) / 86_400_000);

/** The last CSV import is older than 7 days (FR-FIN-11). One a week. */
export function staleImportRule(
  lastImportAt: Date | null,
  week: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  if (!lastImportAt) return [];
  const days = daysSince(lastImportAt, ctx.now);
  if (days <= STALE_IMPORT_DAYS) return [];
  return [
    draft(ctx, base, {
      kind: "stale_import",
      dedupeKey: `stale_import:${week}`,
      severity: "INFO",
      title: "Spending data is out of date",
      body: `The last Finance Clarity import was ${days} days ago. Import the latest export.`,
      linkUrl: "/finance/import",
    }),
  ];
}

/** The latest planner snapshot is older than 30 days (FR-FIN-11). One a week. */
export function staleSnapshotRule(
  takenAt: Date | null,
  week: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  if (!takenAt) return [];
  const days = daysSince(takenAt, ctx.now);
  if (days <= STALE_SNAPSHOT_DAYS) return [];
  return [
    draft(ctx, base, {
      kind: "stale_snapshot",
      dedupeKey: `stale_snapshot:${week}`,
      severity: "INFO",
      title: "Planner data is out of date",
      body: `The planner last synced ${days} days ago. Press "Sync to PLOS" in the Master Planner.`,
      linkUrl: "/settings/connections",
    }),
  ];
}

export interface GoalFundingRow {
  goalKey: string;
  name: string;
  neededPaise: number;
  contributedPaise: number;
  /** Categories linked to the goal; without any, funding can't be measured. */
  linked: boolean;
}

/** Last month a linked planner goal got less than its monthly SIP (FR-FIN-09). */
export function goalFundingRule(
  goals: GoalFundingRow[],
  lastMonth: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  return goals
    .filter((g) => g.linked && g.neededPaise > 0 && g.contributedPaise < g.neededPaise)
    .map((g) =>
      draft(ctx, base, {
        kind: "goal_funding",
        dedupeKey: `goal_funding:${g.goalKey}:${lastMonth}`,
        severity: "WARN",
        title: "A goal got less than planned",
        body: `"${g.name}" received ${Math.floor((g.contributedPaise * 100) / g.neededPaise)}% of its monthly plan in ${monthLabel(lastMonth)}.`,
        linkUrl: "/finance",
        entityType: "planner_goal",
        entityId: g.goalKey,
      }),
    );
}

/** The emergency fund is below six months of expenses. One a week. */
export function emergencyFundRule(
  fund: { currentPaise: number; targetPaise: number } | null,
  week: string,
  ctx: DetectorContext,
  base: Base,
): NudgeDraft[] {
  if (!fund || fund.targetPaise <= 0 || fund.currentPaise >= fund.targetPaise) return [];
  return [
    draft(ctx, base, {
      kind: "emergency_fund",
      dedupeKey: `emergency_fund:${week}`,
      severity: "WARN",
      title: "Emergency fund is below target",
      body: `It covers ${Math.floor((fund.currentPaise * 100) / fund.targetPaise)}% of six months of expenses.`,
      linkUrl: "/finance",
    }),
  ];
}
