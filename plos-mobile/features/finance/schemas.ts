import type {
  BudgetLine,
  Category,
  FinanceClass,
  Holdings,
  ImportBatchRow,
  Loan,
  Overview,
  Transaction,
} from "@/features/finance/use-finance";
import { FINANCE_CLASS_VALUES } from "@/lib/validations/finance";
import { z } from "zod";

/** Finance answers (API §7.10–§7.11), checked on arrival and typed against the web's DTOs. */
const money = z.string();
const budgetLine: z.ZodType<BudgetLine> = z.object({
  planLineKey: z.string(),
  name: z.string(),
  section: z.enum(["INFLOW", "OUTFLOW"]),
  group: z.string(),
  planned: money,
  actual: money,
  difference: money,
  categoryIds: z.array(z.string()),
});
const loan: z.ZodType<Loan> = z.object({
  liabilityKey: z.string(),
  name: z.string(),
  outstanding: money,
  emi: money.nullable(),
  annualRatePct: z.number().nullable(),
  monthsLeft: z.number().nullable(),
});

export const overviewSchema: z.ZodType<Overview> = z.object({
  month: z.string(),
  freshness: z.object({
    lastCsvImportAt: z.string().nullable(),
    lastPlannerSnapshotAt: z.string().nullable(),
  }),
  netWorth: money.nullable(),
  liquidAssets: money.nullable(),
  monthSpend: money,
  monthIncome: money,
  monthPlanned: money.nullable(),
  emergencyFund: z.object({ current: money, target: money }).nullable(),
  savingsCorrections: z.object({ increase: money, spent: money, transfer: money }),
  budgets: z.array(budgetLine),
  goalFunding: z.array(
    z.object({
      goalKey: z.string(),
      name: z.string(),
      target: money,
      saved: money,
      monthlyNeeded: money,
      monthContributions: money,
      linked: z.boolean(),
      behind: z.boolean(),
    }),
  ),
  loans: z.array(loan),
});

const financeClass = z.enum(FINANCE_CLASS_VALUES);
export const transactionListSchema: z.ZodType<Transaction[]> = z.array(
  z.object({
    id: z.string(),
    occurredOn: z.string(),
    direction: z.enum(["INCOME", "EXPENSE"]),
    amount: money,
    sourceCategory: z.string(),
    categoryId: z.string(),
    categoryName: z.string(),
    class: financeClass,
    classSource: z.string(),
    paymentMethod: z.enum(["CASH", "BANK", "CREDIT_CARD", "CREDIT_CARD_PAYMENT"]).nullable(),
    savingsCorrection: z.string().nullable(),
    note: z.string().nullable(),
    importBatchId: z.string(),
  }),
);

const planLine = z.object({ id: z.string(), name: z.string(), group: z.string(), amount: money });
export const holdingsSchema: z.ZodType<Holdings> = z.object({
  snapshot: z.object({ id: z.string(), takenAt: z.string() }),
  holdings: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
      currentValue: money,
      invested: money,
      monthlySip: money,
      isLiquid: z.boolean(),
    }),
  ),
  assets: z.array(planLine),
  liabilities: z.array(planLine),
  inflows: z.array(planLine),
  outflows: z.array(planLine),
  goals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      priority: z.string(),
      years: z.number(),
      currentAmount: money,
      targetAmount: money,
      monthlySip: money,
    }),
  ),
});
export const loanListSchema = z.array(loan);
export const categoryListSchema: z.ZodType<Category[]> = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    class: financeClass,
    planLineKey: z.string().nullable(),
    plannerGoalKey: z.string().nullable(),
    archivedAt: z.string().nullable(),
    updatedAt: z.string(),
  }),
);
export const importHistorySchema: z.ZodType<ImportBatchRow[]> = z.array(
  z.object({
    id: z.string(),
    source: z.string(),
    formatVersion: z.string().nullable(),
    status: z.enum(["PREVIEW", "APPLIED", "FAILED", "EXPIRED"]),
    counts: z.object({
      rows: z.number(),
      new: z.number(),
      duplicate: z.number(),
      invalid: z.number(),
    }),
    errorCode: z.string().nullable().optional(),
    appliedAt: z.string().nullable(),
    createdAt: z.string(),
  }),
);

/** The Finance Clarity CSV preview (API §7.11): only what the phone's import shows. */
export const csvPreviewSchema = z.object({
  id: z.string(),
  source: z.literal("FINANCE_CLARITY_CSV"),
  status: z.string(),
  counts: z.object({
    rows: z.number(),
    new: z.number(),
    /** Counts the `likelyDuplicate` rows too. */
    duplicate: z.number(),
    likelyDuplicate: z.number().optional(),
    invalid: z.number(),
  }),
  likelyDuplicates: z
    .array(
      z.object({
        row: z.number(),
        occurredOn: z.string(),
        amount: money,
        direction: z.enum(["INCOME", "EXPENSE"]),
        note: z.string().nullable(),
        sourceCategory: z.string(),
        existingCategory: z.string(),
      }),
    )
    .optional(),
  invalidRows: z.array(z.object({ row: z.number(), column: z.string(), reason: z.string() })),
  unmappedSources: z.array(
    z.object({ sourceName: z.string(), rowCount: z.number(), isUnknownCategory: z.boolean() }),
  ),
  totals: z.record(z.string(), money),
  notices: z.array(z.string()),
});
export type CsvPreview = z.infer<typeof csvPreviewSchema>;

/** What an import would add: rows that look already imported only when the owner includes them. */
export function importCounts(
  counts: CsvPreview["counts"],
  includeLikely: boolean,
): { likely: number; alreadyIn: number; adding: number } {
  const likely = counts.likelyDuplicate ?? 0;
  return {
    likely,
    alreadyIn: counts.duplicate - likely,
    adding: counts.new + (includeLikely ? likely : 0),
  };
}

export const confirmSchema = z
  .object({
    status: z.string(),
    newCount: z.number().optional(),
    duplicateCount: z.number().optional(),
  })
  .passthrough();

export type {
  BudgetLine,
  Category,
  FinanceClass,
  Holdings,
  ImportBatchRow,
  Loan,
  Overview,
  Transaction,
};

/** Class names (the web's CLASS_LABELS, which live in a hooks file). */
export const CLASS_LABELS: Record<FinanceClass, string> = {
  SPEND: "Spending",
  INCOME: "Income",
  SAVING_TRANSFER: "Saving",
  DEBT_PAYMENT: "Debt payment",
  RECONCILIATION: "Correction",
};
