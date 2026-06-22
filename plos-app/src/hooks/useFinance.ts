"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  FinanceAccountCreateInput,
  FinanceAccountUpdateInput,
  FinanceCategoryCreateInput,
  FinanceCategoryUpdateInput,
  FinanceTransactionCreateInput,
  FinanceTransactionUpdateInput,
  BudgetUpsertInput,
  BudgetUpdateInput,
} from "@/lib/validations/finance";

// ─── Domain types (wire-shapes — all Decimals come back as strings) ──────────

export type FinanceAccountKind =
  | "CHECKING"
  | "SAVINGS"
  | "CREDIT_CARD"
  | "CASH"
  | "INVESTMENT"
  | "LOAN";

export type FinanceCategoryKind = "INCOME" | "EXPENSE";
export type FinanceTransactionKind = "INCOME" | "EXPENSE" | "TRANSFER";

export interface FinanceAccount {
  id: string;
  name: string;
  kind: FinanceAccountKind;
  currency: string;
  openingBalance: string;
  balance: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceCategory {
  id: string;
  name: string;
  kind: FinanceCategoryKind;
  color: string;
  icon: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceTransaction {
  id: string;
  accountId: string;
  categoryId: string | null;
  kind: FinanceTransactionKind;
  amount: string;
  currency: string;
  occurredAt: string;
  note: string | null;
  tags: string[];
  transferToAccountId: string | null;
  account: { id: string; name: string; kind: FinanceAccountKind; currency: string };
  category:
    | { id: string; name: string; kind: FinanceCategoryKind; color: string; icon: string }
    | null;
  transferToAccount:
    | { id: string; name: string; kind: FinanceAccountKind; currency: string }
    | null;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  categoryId: string;
  amount: string;
  monthStart: string;
  category: { id: string; name: string; color: string; icon: string };
  spent: string;
}

export interface FinanceSummary {
  month: string;
  currencies: Array<{
    currency: string;
    totalIncome: string;
    totalExpense: string;
    net: string;
    byCategory: Array<{
      categoryId: string | null;
      name: string;
      color: string;
      icon: string;
      // Always concrete after Audit N1 fix (uncategorised buckets are
      // emitted per-kind, never as null).
      kind: FinanceCategoryKind;
      amount: string;
    }>;
    byAccount: Array<{
      accountId: string;
      name: string;
      kind: FinanceAccountKind;
      balance: string;
    }>;
  }>;
}

export interface TransactionsResponse {
  items: FinanceTransaction[];
  total: number;
  nextSkip: number | null;
}

// ─── Accounts ────────────────────────────────────────────────────────────────

export function useFinanceAccounts(includeArchived = false) {
  return useQuery({
    queryKey: ["finance", "accounts", { includeArchived }],
    queryFn: () =>
      api<FinanceAccount[]>(
        `/api/finance/accounts${includeArchived ? "?includeArchived=1" : ""}`,
      ),
  });
}

export function useCreateFinanceAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceAccountCreateInput) =>
      api<FinanceAccount>("/api/finance/accounts", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useUpdateFinanceAccount(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceAccountUpdateInput) =>
      api<FinanceAccount>(`/api/finance/accounts/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useDeleteFinanceAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true } | { error: string; archived: true }>(
        `/api/finance/accounts/${id}`,
        { method: "DELETE" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

// ─── Categories ──────────────────────────────────────────────────────────────

export function useFinanceCategories(
  filters: { kind?: FinanceCategoryKind; includeArchived?: boolean } = {},
) {
  const qp = new URLSearchParams();
  if (filters.kind) qp.set("kind", filters.kind);
  if (filters.includeArchived) qp.set("includeArchived", "1");
  const qs = qp.toString();
  return useQuery({
    queryKey: ["finance", "categories", filters],
    queryFn: () =>
      api<FinanceCategory[]>(`/api/finance/categories${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateFinanceCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceCategoryCreateInput) =>
      api<FinanceCategory>("/api/finance/categories", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useUpdateFinanceCategory(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceCategoryUpdateInput) =>
      api<FinanceCategory>(`/api/finance/categories/${id}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useDeleteFinanceCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true } | { error: string; archived: true }>(
        `/api/finance/categories/${id}`,
        { method: "DELETE" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

// ─── Transactions ────────────────────────────────────────────────────────────

export interface TransactionFilters {
  from?: string;
  to?: string;
  accountId?: string;
  categoryId?: string;
  kind?: FinanceTransactionKind;
  q?: string;
  take?: number;
  skip?: number;
}

export function useFinanceTransactions(filters: TransactionFilters = {}) {
  const qp = new URLSearchParams();
  if (filters.from) qp.set("from", filters.from);
  if (filters.to) qp.set("to", filters.to);
  if (filters.accountId) qp.set("accountId", filters.accountId);
  if (filters.categoryId) qp.set("categoryId", filters.categoryId);
  if (filters.kind) qp.set("kind", filters.kind);
  if (filters.q) qp.set("q", filters.q);
  if (filters.take != null) qp.set("take", String(filters.take));
  if (filters.skip != null) qp.set("skip", String(filters.skip));
  const qs = qp.toString();
  return useQuery({
    queryKey: ["finance", "transactions", filters],
    queryFn: () =>
      api<TransactionsResponse>(
        `/api/finance/transactions${qs ? `?${qs}` : ""}`,
      ),
  });
}

export function useCreateFinanceTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceTransactionCreateInput) =>
      api<FinanceTransaction>("/api/finance/transactions", {
        method: "POST",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useUpdateFinanceTransaction(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FinanceTransactionUpdateInput) =>
      api<FinanceTransaction>(`/api/finance/transactions/${id}`, {
        method: "PATCH",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useDeleteFinanceTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true }>(`/api/finance/transactions/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

// ─── Budgets ─────────────────────────────────────────────────────────────────

export function useBudgets(month?: string) {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  return useQuery({
    queryKey: ["finance", "budgets", { month: month ?? null }],
    queryFn: () =>
      api<{ items: Budget[]; month: string }>(`/api/finance/budgets${qs}`),
  });
}

export function useUpsertBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BudgetUpsertInput) =>
      api<Budget>("/api/finance/budgets", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useUpdateBudget(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BudgetUpdateInput) =>
      api<Budget>(`/api/finance/budgets/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

export function useDeleteBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true }>(`/api/finance/budgets/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["finance"] }),
  });
}

// ─── Summary ─────────────────────────────────────────────────────────────────

export function useFinanceSummary(month?: string) {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  return useQuery({
    queryKey: ["finance", "summary", { month: month ?? null }],
    queryFn: () => api<FinanceSummary>(`/api/finance/summary${qs}`),
  });
}
