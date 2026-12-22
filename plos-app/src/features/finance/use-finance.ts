"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, apiFetchList } from "@/lib/query";
import type { FinanceClassValue } from "@/lib/validations/finance";

/** Mirrors the DTOs in src/server/finance/* and src/server/imports/* (API §7.10–§7.11). */
export type FinanceClass = FinanceClassValue;
export type PaymentMethod = "CASH" | "BANK" | "CREDIT_CARD" | "CREDIT_CARD_PAYMENT";

export const CLASS_LABELS: Record<FinanceClass, string> = {
  SPEND: "Spending",
  INCOME: "Income",
  SAVING_TRANSFER: "Saving",
  DEBT_PAYMENT: "Debt payment",
  RECONCILIATION: "Correction",
};

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK: "Bank",
  CREDIT_CARD: "Card purchase",
  CREDIT_CARD_PAYMENT: "Card bill",
};

export interface BudgetLine {
  planLineKey: string;
  name: string;
  section: "INFLOW" | "OUTFLOW";
  group: string;
  planned: string;
  actual: string;
  difference: string;
  categoryIds: string[];
}

export interface GoalFunding {
  goalKey: string;
  name: string;
  target: string;
  saved: string;
  monthlyNeeded: string;
  monthContributions: string;
  linked: boolean;
  behind: boolean;
}

export interface Loan {
  liabilityKey: string;
  name: string;
  outstanding: string;
  emi: string | null;
  annualRatePct: number | null;
  monthsLeft: number | null;
}

export interface Overview {
  month: string;
  freshness: { lastCsvImportAt: string | null; lastPlannerSnapshotAt: string | null };
  netWorth: string | null;
  liquidAssets: string | null;
  monthSpend: string;
  monthIncome: string;
  monthPlanned: string | null;
  emergencyFund: { current: string; target: string } | null;
  savingsCorrections: { increase: string; spent: string; transfer: string };
  budgets: BudgetLine[];
  goalFunding: GoalFunding[];
  loans: Loan[];
}

export interface Transaction {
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
  importBatchId: string;
}

export interface Category {
  id: string;
  name: string;
  class: FinanceClass;
  planLineKey: string | null;
  plannerGoalKey: string | null;
  archivedAt: string | null;
  updatedAt: string;
}

export interface PlanLine {
  id: string;
  name: string;
  group: string;
  amount: string;
}

export interface Holdings {
  snapshot: { id: string; takenAt: string };
  holdings: Array<{
    id: string;
    name: string;
    category: string;
    currentValue: string;
    invested: string;
    monthlySip: string;
    isLiquid: boolean;
  }>;
  assets: PlanLine[];
  liabilities: PlanLine[];
  inflows: PlanLine[];
  outflows: PlanLine[];
  goals: Array<{
    id: string;
    name: string;
    priority: string;
    years: number;
    currentAmount: string;
    targetAmount: string;
    monthlySip: string;
  }>;
}

export interface NetWorthPoint {
  takenAt: string;
  totalAssets: string;
  totalLiabilities: string;
  netWorth: string;
  liquidAssets: string;
}

export interface ImportBatchRow {
  id: string;
  source: string;
  formatVersion: string | null;
  status: "PREVIEW" | "APPLIED" | "FAILED" | "EXPIRED";
  counts: { rows: number; new: number; duplicate: number; invalid: number };
  /** `UNDONE`: the owner took this import back (its status is EXPIRED). */
  errorCode?: string | null;
  appliedAt: string | null;
  createdAt: string;
}

export const FINANCE_KEY = ["finance"] as const;
export const IMPORTS_KEY = ["imports"] as const;

const withMonth = (path: string, month?: string) => (month ? `${path}?month=${month}` : path);

export function useOverview(month?: string) {
  return useQuery({
    queryKey: [...FINANCE_KEY, "overview", month ?? "current"],
    queryFn: () => apiFetch<Overview>(withMonth("/api/finance/overview", month)),
  });
}

export function useBudgets(month?: string) {
  return useQuery({
    queryKey: [...FINANCE_KEY, "budgets", month ?? "current"],
    queryFn: () => apiFetch<BudgetLine[]>(withMonth("/api/finance/budgets", month)),
  });
}

export interface TransactionFilters {
  month?: string;
  categoryId?: string;
  class?: FinanceClass;
  paymentMethod?: PaymentMethod | "NONE";
}

/** Last day of a `YYYY-MM` month. */
export function monthLastDay(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

export function useTransactions(filters: TransactionFilters, cursor: string | null) {
  const params = new URLSearchParams({ limit: "50" });
  if (filters.month) {
    params.set("from", `${filters.month}-01`);
    params.set("to", monthLastDay(filters.month));
  }
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  if (filters.class) params.set("class", filters.class);
  if (filters.paymentMethod) params.set("paymentMethod", filters.paymentMethod);
  if (cursor) params.set("cursor", cursor);
  return useQuery({
    queryKey: [...FINANCE_KEY, "transactions", filters, cursor],
    queryFn: () => apiFetchList<Transaction[]>(`/api/finance/transactions?${params.toString()}`),
  });
}

export function useCategories() {
  return useQuery({
    queryKey: [...FINANCE_KEY, "categories"],
    queryFn: () => apiFetch<Category[]>("/api/finance/categories"),
  });
}

export function useHoldings() {
  return useQuery({
    queryKey: [...FINANCE_KEY, "holdings"],
    queryFn: () => apiFetch<Holdings | null>("/api/finance/holdings"),
  });
}

export function useNetWorth() {
  return useQuery({
    queryKey: [...FINANCE_KEY, "net-worth"],
    queryFn: () => apiFetch<NetWorthPoint[]>("/api/finance/net-worth"),
  });
}

export function useLoans() {
  return useQuery({
    queryKey: [...FINANCE_KEY, "loans"],
    queryFn: () => apiFetch<Loan[]>("/api/finance/loans"),
  });
}

export function useImportHistory() {
  return useQuery({
    queryKey: [...IMPORTS_KEY, "history"],
    queryFn: () => apiFetch<ImportBatchRow[]>("/api/imports?limit=50"),
  });
}

/** Refreshes every finance view (and the Board and goals, which read finance data). */
export function useRefreshFinance() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: FINANCE_KEY }),
      client.invalidateQueries({ queryKey: IMPORTS_KEY }),
      client.invalidateQueries({ queryKey: ["board"] }),
      client.invalidateQueries({ queryKey: ["goals"] }),
    ]);
}

/** Takes an applied Finance Clarity import back: its transactions are deleted (API §7.11). */
export function useUndoImport() {
  const refresh = useRefreshFinance();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ batchId: string; removedCount: number }>(`/api/imports/${id}/undo`, {
        method: "POST",
      }),
    onSettled: () => refresh(),
  });
}
