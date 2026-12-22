import "server-only";
import { addMonths, monthEnd, toDbDate, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { toPaise } from "@/lib/money";
import {
  budgetLines,
  emergencyFundOf,
  goalFunding,
  latestSnapshot,
  type Snapshot,
} from "@/server/finance/service";
import { addingDirection, netPaise } from "@/server/finance/rules";
import {
  budgetLineRule,
  emergencyFundRule,
  goalFundingRule,
  noSalaryRule,
  savingsSpentRule,
  staleImportRule,
  staleSnapshotRule,
  unattributedSpikeRule,
} from "./finance-rules";
import type { Detector } from "./detectors";
import type { DetectorContext } from "./rules";

/**
 * Finance detectors (PRD §8.6 Finance, FR-FIN-11). They read the latest
 * snapshot and the imported rows; the rules in ./finance-rules.ts decide.
 */
const monthOf = (day: string) => day.slice(0, 7);
const rangeOf = (month: string) => {
  const from = `${month}-01`;
  return { gte: toDbDate(from), lte: toDbDate(monthEnd(from)) };
};
const previousMonth = (month: string, n = 1) => monthOf(addMonths(`${month}-01`, -n));

async function base(userId: string) {
  const pillar = await prisma.pillar.findFirst({
    where: { userId, key: "FINANCE" },
    select: { id: true },
  });
  return { pillarId: pillar?.id ?? null };
}

async function withSnapshot<T>(
  ctx: DetectorContext,
  run: (s: Snapshot, b: { pillarId: string | null }) => Promise<T[]> | T[],
): Promise<T[]> {
  const snapshot = await latestSnapshot(ctx.userId);
  return snapshot ? run(snapshot, await base(ctx.userId)) : [];
}

const budgetLine: Detector = {
  kind: "budget_line",
  run: (ctx) =>
    withSnapshot(ctx, async (s, b) => {
      const month = monthOf(ctx.today);
      const lines = await budgetLines(ctx.userId, s, month);
      return budgetLineRule(
        lines.map((l) => ({
          planLineKey: l.planLineKey,
          name: l.name,
          section: l.section,
          plannedPaise: toPaise(l.planned),
          actualPaise: toPaise(l.actual),
        })),
        month,
        ctx,
        b,
      );
    }),
};

const noSalary: Detector = {
  kind: "no_salary",
  async run(ctx) {
    const month = previousMonth(monthOf(ctx.today));
    const where = { userId: ctx.userId, occurredOn: rangeOf(month) };
    const [rowCount, incomeCount] = await Promise.all([
      prisma.financeTransaction.count({ where }),
      // Money paid back out of an income category isn't a salary.
      prisma.financeTransaction.count({
        where: { ...where, class: "INCOME", direction: "INCOME" },
      }),
    ]);
    return noSalaryRule({ month, rowCount, incomeCount }, ctx, await base(ctx.userId));
  },
};

const unattributedSpike: Detector = {
  kind: "unattributed_spike",
  async run(ctx) {
    const month = monthOf(ctx.today);
    const unplanned = {
      userId: ctx.userId,
      class: "SPEND" as const,
      category: { planLineKey: null },
    };
    const sum = async (from: string, to: string) => {
      const sums = await prisma.financeTransaction.groupBy({
        by: ["direction"],
        where: { ...unplanned, occurredOn: { gte: toDbDate(from), lte: toDbDate(to) } },
        _sum: { amount: true },
      });
      return netPaise(
        sums.map((s) => ({ direction: s.direction, amount: s._sum.amount ?? 0 })),
        addingDirection("SPEND"),
      );
    };
    const [current, previous] = await Promise.all([
      sum(`${month}-01`, ctx.today),
      sum(`${previousMonth(month, 3)}-01`, monthEnd(`${previousMonth(month)}-01`)),
    ]);
    return unattributedSpikeRule(
      { month, currentPaise: current, previousAveragePaise: Math.round(previous / 3) },
      ctx,
      await base(ctx.userId),
    );
  },
};

const savingsSpent: Detector = {
  kind: "savings_spent",
  async run(ctx) {
    const month = monthOf(ctx.today);
    const count = await prisma.financeTransaction.count({
      where: { userId: ctx.userId, savingsCorrection: "SPENT", occurredOn: rangeOf(month) },
    });
    return savingsSpentRule(count, month, ctx, await base(ctx.userId));
  },
};

const staleImport: Detector = {
  kind: "stale_import",
  async run(ctx) {
    const last = await prisma.importBatch.findFirst({
      where: { userId: ctx.userId, source: "FINANCE_CLARITY_CSV", status: "APPLIED" },
      orderBy: { appliedAt: "desc" },
      select: { appliedAt: true },
    });
    return staleImportRule(
      last?.appliedAt ?? null,
      weekStart(ctx.today),
      ctx,
      await base(ctx.userId),
    );
  },
};

const staleSnapshot: Detector = {
  kind: "stale_snapshot",
  run: (ctx) =>
    withSnapshot(ctx, (s, b) => staleSnapshotRule(s.takenAt, weekStart(ctx.today), ctx, b)),
};

const goalFundingBehind: Detector = {
  kind: "goal_funding",
  run: (ctx) =>
    withSnapshot(ctx, async (s, b) => {
      const month = previousMonth(monthOf(ctx.today));
      const rows = await goalFunding(ctx.userId, s, month);
      return goalFundingRule(
        rows.map((g) => ({
          goalKey: g.goalKey,
          name: g.name,
          neededPaise: toPaise(g.monthlyNeeded),
          contributedPaise: toPaise(g.monthContributions),
          linked: g.linked,
        })),
        month,
        ctx,
        b,
      );
    }),
};

const emergencyFund: Detector = {
  kind: "emergency_fund",
  run: (ctx) =>
    withSnapshot(ctx, (s, b) => {
      const fund = emergencyFundOf(s);
      return emergencyFundRule(
        { currentPaise: toPaise(fund.current), targetPaise: toPaise(fund.target) },
        weekStart(ctx.today),
        ctx,
        b,
      );
    }),
};

export const FINANCE_DETECTORS: readonly Detector[] = [
  budgetLine,
  noSalary,
  unattributedSpike,
  savingsSpent,
  staleImport,
  staleSnapshot,
  goalFundingBehind,
  emergencyFund,
];
