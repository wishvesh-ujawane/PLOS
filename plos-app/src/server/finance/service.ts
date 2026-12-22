import "server-only";
import type { Direction, FinanceClass, PaymentMethod, Prisma } from "@/generated/prisma/client";
import { addMonths, fromDbDate, istDayRange, monthEnd, toDbDate, todayIst } from "@/lib/dates";
import { extractBizTags } from "@/lib/businesses";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { fromPaise, sumMoney, toMoneyString, toPaise } from "@/lib/money";
import type { LoanTermsInput, TransactionsQuery } from "@/lib/validations/finance";
import {
  EMERGENCY_FUND_MONTHS,
  addingDirection,
  isEmergencyFundHolding,
  netPaise,
  payoff,
  prepayment,
} from "./rules";

/**
 * Finance views (PRD FR-FIN-07..10, API §7.10): everything is calculated from
 * the latest planner snapshot, the imported transactions and the categories.
 * Money is returned as strings. Totals are net: a refund lowers the spending it
 * belongs to (`netPaise`, owner decision 22 Dec 2026).
 */
const DEFAULT_LIMIT = 50;

export const currentMonth = () => todayIst().slice(0, 7);

function monthRange(month: string) {
  const from = `${month}-01`;
  return { gte: toDbDate(from), lte: toDbDate(monthEnd(from)) };
}

export async function latestSnapshot(userId: string) {
  return prisma.plannerSnapshot.findFirst({
    where: { userId },
    orderBy: [{ takenAt: "desc" }, { id: "desc" }],
    include: { holdings: true, lineItems: true, goals: true },
  });
}
export type Snapshot = NonNullable<Awaited<ReturnType<typeof latestSnapshot>>>;

/** Grouped sums (always grouped by direction too) as rows for `netPaise`. */
const summed = (sums: Array<{ direction: Direction; _sum: { amount: Prisma.Decimal | null } }>) =>
  sums.map((s) => ({ direction: s.direction, amount: s._sum.amount ?? 0 }));

/** One class's net total from sums grouped by class and direction. */
const classTotal = (
  sums: Array<{
    class: FinanceClass;
    direction: Direction;
    _sum: { amount: Prisma.Decimal | null };
  }>,
  cls: FinanceClass,
) => fromPaise(netPaise(summed(sums.filter((s) => s.class === cls)), addingDirection(cls)));

const sumAmounts = (rows: Array<{ amount: Prisma.Decimal }>) => sumMoney(rows.map((r) => r.amount));

export interface PlannerGoalValue {
  name: string;
  current: number;
  target: number;
}

/** Planner goals in the latest snapshot, by planner id (goal measure PLANNER_GOAL, FR-GOL-01). */
export async function plannerGoalValues(userId: string): Promise<Map<string, PlannerGoalValue>> {
  const snapshot = await prisma.plannerSnapshot.findFirst({
    where: { userId },
    orderBy: [{ takenAt: "desc" }, { id: "desc" }],
    select: {
      goals: { select: { externalId: true, name: true, currentAmount: true, targetAmount: true } },
    },
  });
  return new Map(
    (snapshot?.goals ?? []).map((g) => [
      g.externalId,
      { name: g.name, current: g.currentAmount.toNumber(), target: g.targetAmount.toNumber() },
    ]),
  );
}

// ── Transactions ────────────────────────────────────────────────────────────

export interface TransactionDto {
  id: string;
  occurredOn: string;
  direction: "INCOME" | "EXPENSE";
  amount: string;
  sourceCategory: string;
  categoryId: string;
  categoryName: string;
  class: FinanceClass;
  classSource: string;
  paymentMethod: PaymentMethod | null;
  savingsCorrection: string | null;
  note: string | null;
  businessId: string | null;
  importBatchId: string;
}

/** Read-only list, newest first (FR-FIN-01c filters). */
export async function listTransactions(
  userId: string,
  q: TransactionsQuery,
): Promise<{ items: TransactionDto[]; nextCursor: string | null }> {
  const limit = q.limit ?? DEFAULT_LIMIT;
  const offset = q.cursor ? Number(q.cursor) : 0;
  const where: Prisma.FinanceTransactionWhereInput = {
    userId,
    ...(q.from || q.to
      ? {
          occurredOn: {
            ...(q.from ? { gte: toDbDate(q.from) } : {}),
            ...(q.to ? { lte: toDbDate(q.to) } : {}),
          },
        }
      : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.class ? { class: q.class } : {}),
    ...(q.direction ? { direction: q.direction } : {}),
    ...(q.businessId ? { businessId: q.businessId } : {}),
    ...(q.paymentMethod
      ? { paymentMethod: q.paymentMethod === "NONE" ? null : q.paymentMethod }
      : {}),
  };
  const rows = await prisma.financeTransaction.findMany({
    where,
    orderBy: [{ occurredOn: "desc" }, { id: "desc" }],
    include: { category: { select: { name: true } } },
    skip: offset,
    take: limit + 1,
  });
  return {
    items: rows.slice(0, limit).map((r) => ({
      id: r.id,
      occurredOn: fromDbDate(r.occurredOn),
      direction: r.direction,
      amount: toMoneyString(r.amount),
      sourceCategory: r.sourceCategory,
      categoryId: r.categoryId,
      categoryName: r.category.name,
      class: r.class,
      classSource: r.classSource,
      paymentMethod: r.paymentMethod,
      savingsCorrection: r.savingsCorrection,
      note: r.note,
      businessId: r.businessId,
      importBatchId: r.importBatchId,
    })),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

// ── Businesses (FR-FIN-13, FR-BIZ-04, FR-BIZ-06) ───────────────────────────

/**
 * Links unlinked transactions whose note carries `#biz-<slug>` to the
 * business (when the business is created or its slug changes). Returns the
 * number linked.
 */
export async function linkBusinessTag(
  userId: string,
  businessId: string,
  slug: string,
): Promise<number> {
  const rows = await prisma.financeTransaction.findMany({
    where: {
      userId,
      businessId: null,
      note: { contains: `#biz-${slug}`, mode: "insensitive" },
    },
    select: { id: true, note: true },
  });
  const ids = rows.filter((r) => extractBizTags(r.note).includes(slug)).map((r) => r.id);
  if (ids.length === 0) return 0;
  const { count } = await prisma.financeTransaction.updateMany({
    where: { userId, id: { in: ids }, businessId: null },
    data: { businessId },
  });
  return count;
}

export interface BusinessMoney {
  income: string;
  expenses: string;
  profit: string;
}

function toBusinessMoney(income: number, expenses: number): BusinessMoney {
  return {
    income: fromPaise(income),
    expenses: fromPaise(expenses),
    profit: fromPaise(income - expenses),
  };
}

/** Linked rows in a range: the INCOME class is income, SPEND is expenses, both net. */
async function businessRows(userId: string, from: string, to: string, businessId?: string) {
  return prisma.financeTransaction.findMany({
    where: {
      userId,
      businessId: businessId ?? { not: null },
      class: { in: ["INCOME", "SPEND"] },
      occurredOn: { gte: toDbDate(from), lte: toDbDate(to) },
    },
    select: { businessId: true, occurredOn: true, class: true, direction: true, amount: true },
  });
}

type BusinessRow = Awaited<ReturnType<typeof businessRows>>[number];

function businessMoney(rows: BusinessRow[]): BusinessMoney {
  const net = (cls: FinanceClass) =>
    netPaise(
      rows.filter((r) => r.class === cls),
      addingDirection(cls),
    );
  return toBusinessMoney(net("INCOME"), net("SPEND"));
}

/** Income, expenses and profit per business for `from`..`to` (list view, second income). */
export async function businessTotals(
  userId: string,
  from: string,
  to: string,
): Promise<Map<string, BusinessMoney>> {
  const byBusiness = new Map<string, BusinessRow[]>();
  for (const r of await businessRows(userId, from, to)) {
    const rows = byBusiness.get(r.businessId!);
    if (rows) rows.push(r);
    else byBusiness.set(r.businessId!, [r]);
  }
  return new Map([...byBusiness].map(([id, rows]) => [id, businessMoney(rows)]));
}

/** Profit and loss by month for one business, oldest first (FR-BIZ-04). */
export async function businessMonthly(
  userId: string,
  businessId: string,
  months: number,
  today = todayIst(),
): Promise<Array<BusinessMoney & { month: string }>> {
  const first = addMonths(`${today.slice(0, 7)}-01`, -(months - 1));
  const rows = await businessRows(userId, first, today, businessId);
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(first, i).slice(0, 7);
    const inMonth = rows.filter((r) => fromDbDate(r.occurredOn).startsWith(month));
    return { month, ...businessMoney(inMonth) };
  });
}

// ── Budgets (FR-FIN-08) ─────────────────────────────────────────────────────

/**
 * Spending and income for a range of days, plus how much of the month's
 * planned outflow is used (weekly review, FR-REV-02). Same class rules as
 * the overview: only SPEND counts as spending, net of refunds.
 */
export async function rangeFinance(
  userId: string,
  from: string,
  to: string,
): Promise<{ spend: string; income: string; monthSpend: string; monthPlanned: string | null }> {
  const month = to.slice(0, 7);
  const [range, monthly, snapshot] = await Promise.all([
    prisma.financeTransaction.groupBy({
      by: ["class", "direction"],
      where: { userId, occurredOn: { gte: toDbDate(from), lte: toDbDate(to) } },
      _sum: { amount: true },
    }),
    prisma.financeTransaction.groupBy({
      by: ["class", "direction"],
      where: { userId, class: "SPEND", occurredOn: monthRange(month) },
      _sum: { amount: true },
    }),
    latestSnapshot(userId),
  ]);
  return {
    spend: classTotal(range, "SPEND"),
    income: classTotal(range, "INCOME"),
    monthSpend: classTotal(monthly, "SPEND"),
    monthPlanned: snapshot
      ? sumAmounts(snapshot.lineItems.filter((l) => l.section === "OUTFLOW"))
      : null,
  };
}

export interface BudgetLine {
  planLineKey: string;
  name: string;
  section: "INFLOW" | "OUTFLOW";
  group: string;
  planned: string;
  actual: string;
  /** planned − actual: positive = under plan (outflows) / still to come (inflows). */
  difference: string;
  categoryIds: string[];
}

export async function budgetLines(
  userId: string,
  snapshot: Snapshot,
  month: string,
): Promise<BudgetLine[]> {
  const lines = snapshot.lineItems.filter(
    (l): l is typeof l & { section: "INFLOW" | "OUTFLOW" } =>
      l.section === "INFLOW" || l.section === "OUTFLOW",
  );
  const categories = await prisma.financeCategory.findMany({
    where: { userId, planLineKey: { in: lines.map((l) => l.externalId) } },
    select: { id: true, planLineKey: true },
  });
  const sums = await prisma.financeTransaction.groupBy({
    by: ["categoryId", "direction"],
    where: {
      userId,
      categoryId: { in: categories.map((c) => c.id) },
      occurredOn: monthRange(month),
      // FR-FIN-04: card bill payments and savings corrections are never spending.
      class: { not: "RECONCILIATION" },
      classSource: { not: "PAYMENT_METHOD" },
    },
    _sum: { amount: true },
  });
  return lines.map((line) => {
    const ids = categories.filter((c) => c.planLineKey === line.externalId).map((c) => c.id);
    const actual = fromPaise(
      netPaise(
        summed(sums.filter((s) => ids.includes(s.categoryId))),
        line.section === "OUTFLOW" ? "EXPENSE" : "INCOME",
      ),
    );
    return {
      planLineKey: line.externalId,
      name: line.name,
      section: line.section,
      group: line.groupName,
      planned: toMoneyString(line.amount),
      actual,
      difference: fromPaise(toPaise(line.amount) - toPaise(actual)),
      categoryIds: ids,
    };
  });
}

export async function getBudgets(userId: string, month = currentMonth()): Promise<BudgetLine[]> {
  const snapshot = await latestSnapshot(userId);
  return snapshot ? budgetLines(userId, snapshot, month) : [];
}

/**
 * Spending per category for a month (chat tool `get_spending`, FR-CHT-04).
 * Same rules as budgets: card bill payments and savings corrections never
 * count, and a refund comes off its category.
 */
export async function spendingByCategory(
  userId: string,
  month: string,
): Promise<Array<{ category: string; amount: string }>> {
  const sums = await prisma.financeTransaction.groupBy({
    by: ["categoryId", "direction"],
    where: {
      userId,
      class: "SPEND",
      classSource: { not: "PAYMENT_METHOD" },
      occurredOn: monthRange(month),
    },
    _sum: { amount: true },
  });
  const categoryIds = [...new Set(sums.map((s) => s.categoryId))];
  const names = new Map(
    (
      await prisma.financeCategory.findMany({
        where: { userId, id: { in: categoryIds } },
        select: { id: true, name: true },
      })
    ).map((c) => [c.id, c.name]),
  );
  return categoryIds
    .map((id) => ({
      category: names.get(id) ?? "Other",
      amount: fromPaise(
        netPaise(summed(sums.filter((s) => s.categoryId === id)), addingDirection("SPEND")),
      ),
    }))
    .sort((a, b) => toPaise(b.amount) - toPaise(a.amount));
}

// ── Loans (FR-FIN-10) ───────────────────────────────────────────────────────

export interface LoanDto {
  liabilityKey: string;
  name: string;
  outstanding: string;
  emi: string | null;
  annualRatePct: number | null;
  /** Null without an EMI, or when the EMI doesn't cover the interest. */
  monthsLeft: number | null;
}

async function loansOf(userId: string, snapshot: Snapshot | null): Promise<LoanDto[]> {
  if (!snapshot) return [];
  const terms = await prisma.liabilityTerm.findMany({ where: { userId } });
  return snapshot.lineItems
    .filter((l) => l.section === "LIABILITY")
    .map((l) => {
      const t = terms.find((x) => x.liabilityKey === l.externalId);
      const rate = t?.annualRatePct ? Number(t.annualRatePct) : null;
      return {
        liabilityKey: l.externalId,
        name: l.name,
        outstanding: toMoneyString(l.amount),
        emi: t ? toMoneyString(t.emi) : null,
        annualRatePct: rate,
        monthsLeft: t ? (payoff(toPaise(l.amount), toPaise(t.emi), rate)?.months ?? null) : null,
      };
    });
}

export async function getLoans(userId: string): Promise<LoanDto[]> {
  return loansOf(userId, await latestSnapshot(userId));
}

async function loanLine(userId: string, liabilityKey: string) {
  const snapshot = await latestSnapshot(userId);
  const line = snapshot?.lineItems.find(
    (l) => l.section === "LIABILITY" && l.externalId === liabilityKey,
  );
  if (!line) throw new AppError("NOT_FOUND", "This loan isn't in your latest planner data.");
  return line;
}

export async function setLoanTerms(
  userId: string,
  liabilityKey: string,
  input: LoanTermsInput,
): Promise<LoanDto> {
  await loanLine(userId, liabilityKey);
  const annualRatePct = input.annualRatePct ?? null;
  await prisma.liabilityTerm.upsert({
    where: { userId_liabilityKey: { userId, liabilityKey } },
    create: { userId, liabilityKey, emi: input.emi, annualRatePct },
    update: { emi: input.emi, annualRatePct },
  });
  const loan = (await getLoans(userId)).find((l) => l.liabilityKey === liabilityKey);
  if (!loan) throw new AppError("NOT_FOUND");
  return loan;
}

export async function deleteLoanTerms(userId: string, liabilityKey: string): Promise<null> {
  const { count } = await prisma.liabilityTerm.deleteMany({ where: { userId, liabilityKey } });
  if (count === 0) throw new AppError("NOT_FOUND", "No EMI is saved for this loan.");
  return null;
}

/** Prepayment what-if; nothing is saved (FR-FIN-10). */
export async function previewPrepayment(
  userId: string,
  liabilityKey: string,
  amount: string,
  today = todayIst(),
): Promise<{ newEndDate: string; monthsSaved: number; interestSaved: string | null }> {
  const line = await loanLine(userId, liabilityKey);
  const terms = await prisma.liabilityTerm.findUnique({
    where: { userId_liabilityKey: { userId, liabilityKey } },
  });
  if (!terms) {
    throw new AppError("VALIDATION_FAILED", "Enter this loan's EMI first.", {
      fields: { emi: "Enter this loan's EMI first." },
    });
  }
  const rate = terms.annualRatePct ? Number(terms.annualRatePct) : null;
  const result = prepayment(toPaise(line.amount), toPaise(terms.emi), rate, toPaise(amount));
  if (!result) {
    throw new AppError(
      "VALIDATION_FAILED",
      "The EMI doesn't cover the interest, so the loan never ends.",
    );
  }
  return {
    newEndDate: addMonths(today, result.months),
    monthsSaved: result.monthsSaved,
    interestSaved: result.interestSavedPaise === null ? null : fromPaise(result.interestSavedPaise),
  };
}

// ── Net worth and holdings (FR-FIN-07) ──────────────────────────────────────

export async function getNetWorth(
  userId: string,
  range: { from?: string | undefined; to?: string | undefined },
) {
  const rows = await prisma.plannerSnapshot.findMany({
    where: {
      userId,
      ...(range.from || range.to
        ? {
            takenAt: {
              ...(range.from ? { gte: istDayRange(range.from).start } : {}),
              ...(range.to ? { lt: istDayRange(range.to).end } : {}),
            },
          }
        : {}),
    },
    orderBy: { takenAt: "asc" },
    select: { takenAt: true, totalAssets: true, totalLiabilities: true, liquidAssets: true },
  });
  return rows.map((r) => ({
    takenAt: r.takenAt.toISOString(),
    totalAssets: toMoneyString(r.totalAssets),
    totalLiabilities: toMoneyString(r.totalLiabilities),
    netWorth: fromPaise(toPaise(r.totalAssets) - toPaise(r.totalLiabilities)),
    liquidAssets: toMoneyString(r.liquidAssets),
  }));
}

export async function getHoldings(userId: string) {
  const s = await latestSnapshot(userId);
  if (!s) return null;
  const lines = (section: string) =>
    s.lineItems
      .filter((l) => l.section === section)
      .map((l) => ({
        id: l.externalId,
        name: l.name,
        group: l.groupName,
        amount: toMoneyString(l.amount),
      }));
  return {
    snapshot: { id: s.id, takenAt: s.takenAt.toISOString() },
    holdings: s.holdings.map((h) => ({
      id: h.externalId,
      name: h.name,
      category: h.category,
      currentValue: toMoneyString(h.currentValue),
      invested: toMoneyString(h.invested),
      monthlySip: toMoneyString(h.monthlySip),
      isLiquid: h.isLiquid,
    })),
    assets: lines("ASSET"),
    liabilities: lines("LIABILITY"),
    inflows: lines("INFLOW"),
    outflows: lines("OUTFLOW"),
    goals: s.goals.map((g) => ({
      id: g.externalId,
      name: g.name,
      priority: g.priority,
      years: Number(g.years),
      currentAmount: toMoneyString(g.currentAmount),
      targetAmount: toMoneyString(g.targetAmount),
      monthlySip: toMoneyString(g.monthlySip),
    })),
  };
}

// ── Overview ────────────────────────────────────────────────────────────────

export interface GoalFunding {
  goalKey: string;
  name: string;
  target: string;
  saved: string;
  /** The planner's monthly SIP for the goal (owner decision, 9 Dec 2026). */
  monthlyNeeded: string;
  /** SAVING_TRANSFER rows this month in categories linked to the goal, less withdrawals (FR-FIN-09). */
  monthContributions: string;
  /** At least one category is linked to the goal, so contributions can be measured. */
  linked: boolean;
  behind: boolean;
}

export async function goalFunding(
  userId: string,
  snapshot: Snapshot,
  month: string,
): Promise<GoalFunding[]> {
  const categories = await prisma.financeCategory.findMany({
    where: { userId, plannerGoalKey: { in: snapshot.goals.map((g) => g.externalId) } },
    select: { id: true, plannerGoalKey: true },
  });
  const sums = await prisma.financeTransaction.groupBy({
    by: ["categoryId", "direction"],
    where: {
      userId,
      class: "SAVING_TRANSFER",
      categoryId: { in: categories.map((c) => c.id) },
      occurredOn: monthRange(month),
    },
    _sum: { amount: true },
  });
  return snapshot.goals.map((g) => {
    const ids = categories.filter((c) => c.plannerGoalKey === g.externalId).map((c) => c.id);
    const contributed = fromPaise(
      netPaise(
        summed(sums.filter((s) => ids.includes(s.categoryId))),
        addingDirection("SAVING_TRANSFER"),
      ),
    );
    return {
      goalKey: g.externalId,
      name: g.name,
      target: toMoneyString(g.targetAmount),
      saved: toMoneyString(g.currentAmount),
      monthlyNeeded: toMoneyString(g.monthlySip),
      monthContributions: contributed,
      linked: ids.length > 0,
      behind: ids.length > 0 && toPaise(contributed) < toPaise(g.monthlySip),
    };
  });
}

/** "Cash & deposits" holdings vs six months of the planner's expenses (owner decision, 9 Dec 2026). */
export function emergencyFundOf(snapshot: Snapshot): { current: string; target: string } {
  const profile = snapshot.profile as { monthlyExpenses?: number };
  return {
    current: sumMoney(
      snapshot.holdings
        .filter((h) => isEmergencyFundHolding(h.category))
        .map((h) => h.currentValue),
    ),
    target: fromPaise(toPaise(profile.monthlyExpenses ?? 0) * EMERGENCY_FUND_MONTHS),
  };
}

export async function getOverview(userId: string, month = currentMonth()) {
  const [snapshot, lastCsv, classSums, corrections] = await Promise.all([
    latestSnapshot(userId),
    prisma.importBatch.findFirst({
      where: { userId, source: "FINANCE_CLARITY_CSV", status: "APPLIED" },
      orderBy: { appliedAt: "desc" },
      select: { appliedAt: true },
    }),
    prisma.financeTransaction.groupBy({
      by: ["class", "direction"],
      where: { userId, occurredOn: monthRange(month) },
      _sum: { amount: true },
    }),
    prisma.financeTransaction.groupBy({
      by: ["savingsCorrection"],
      where: { userId, occurredOn: monthRange(month), savingsCorrection: { not: null } },
      _sum: { amount: true },
    }),
  ]);
  const correction = (c: string) =>
    toMoneyString(corrections.find((s) => s.savingsCorrection === c)?._sum.amount ?? 0);

  return {
    month,
    freshness: {
      lastCsvImportAt: lastCsv?.appliedAt?.toISOString() ?? null,
      lastPlannerSnapshotAt: snapshot?.takenAt.toISOString() ?? null,
    },
    netWorth: snapshot
      ? fromPaise(toPaise(snapshot.totalAssets) - toPaise(snapshot.totalLiabilities))
      : null,
    liquidAssets: snapshot ? toMoneyString(snapshot.liquidAssets) : null,
    monthSpend: classTotal(classSums, "SPEND"),
    monthIncome: classTotal(classSums, "INCOME"),
    monthPlanned: snapshot
      ? sumAmounts(snapshot.lineItems.filter((l) => l.section === "OUTFLOW"))
      : null,
    emergencyFund: snapshot ? emergencyFundOf(snapshot) : null,
    savingsCorrections: {
      increase: correction("INCREASE"),
      spent: correction("SPENT"),
      transfer: correction("TRANSFER"),
    },
    budgets: snapshot ? await budgetLines(userId, snapshot, month) : [],
    goalFunding: snapshot ? await goalFunding(userId, snapshot, month) : [],
    loans: await loansOf(userId, snapshot),
  };
}
