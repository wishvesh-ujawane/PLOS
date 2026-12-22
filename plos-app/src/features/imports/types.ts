import type { FinanceClass, PaymentMethod } from "@/features/finance/use-finance";

/** Mirrors `CsvImportPreview` and `PlannerImportPreview` (API §7.11). */
export interface CsvPreview {
  id: string;
  source: "FINANCE_CLARITY_CSV";
  formatVersion: "fc-csv-v1" | "fc-csv-v2";
  status: "PREVIEW" | "APPLIED" | "FAILED" | "EXPIRED";
  expiresAt: string | null;
  /** `duplicate` counts the `likelyDuplicate` rows too; `new` is what a plain confirm adds. */
  counts: {
    rows: number;
    new: number;
    duplicate: number;
    likelyDuplicate: number;
    invalid: number;
  };
  likelyDuplicates: Array<{
    row: number;
    occurredOn: string;
    amount: string;
    direction: "INCOME" | "EXPENSE";
    note: string | null;
    sourceCategory: string;
    existingCategory: string;
  }>;
  invalidRows: Array<{ row: number; column: string; reason: string }>;
  autoClassified: Array<{ rule: string; count: number }>;
  unmappedSources: Array<{ sourceName: string; rowCount: number; isUnknownCategory: boolean }>;
  sources: Array<{
    sourceName: string;
    rowCount: number;
    isUnknownCategory: boolean;
    categoryId: string | null;
    categoryName: string | null;
    categoryClass: FinanceClass | null;
    autoClassified: Array<{ rule: string; count: number }>;
    mapped: boolean;
  }>;
  totals: Record<FinanceClass, string>;
  sample: Array<{
    row: number;
    occurredOn: string;
    sourceCategory: string;
    amount: string;
    note: string | null;
    direction: "INCOME" | "EXPENSE";
    paymentMethod: PaymentMethod | null;
    savingsCorrection: string | null;
    class: FinanceClass | null;
    duplicate: boolean;
    likelyDuplicate: boolean;
  }>;
  notices: string[];
}

export interface PlannerPreview {
  id: string | null;
  source: "PLANNER_JSON";
  formatVersion: string;
  status: "PREVIEW" | "UNCHANGED" | "APPLIED" | "FAILED" | "EXPIRED";
  expiresAt: string | null;
  counts: Record<"holdings" | "assets" | "liabilities" | "inflows" | "outflows" | "goals", number>;
  totals: { totalAssets: string; totalLiabilities: string; liquidAssets: string; netWorth: string };
  notices: string[];
}

export type Preview = CsvPreview | PlannerPreview;
