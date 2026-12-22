import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useApi } from "~/lib/sync/provider";
import {
  categoryListSchema,
  confirmSchema,
  csvPreviewSchema,
  holdingsSchema,
  importHistorySchema,
  loanListSchema,
  overviewSchema,
  transactionListSchema,
} from "./schemas";

export const FINANCE_KEY = ["finance"] as const;

/**
 * Finance on the phone is read from the saved copy (PRD FR-MOB-03). Imports,
 * loan terms and every finance setting are online-only (FR-MOB-06).
 */
export function useOverview(month: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...FINANCE_KEY, "overview", month],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/finance/overview?month=${month}`, {
          schema: overviewSchema,
          signal,
        })
      ).data,
  });
}

export function useTransactions(direction: "INCOME" | "EXPENSE" | null) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...FINANCE_KEY, "transactions", direction],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: "50" });
      if (direction) params.set("direction", direction);
      if (pageParam) params.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/finance/transactions?${params}`, {
        schema: transactionListSchema,
        signal,
      });
      return {
        items: data,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function useHoldings() {
  const api = useApi();
  return useQuery({
    queryKey: [...FINANCE_KEY, "holdings"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/finance/holdings", { schema: holdingsSchema.nullable(), signal }))
        .data,
  });
}

export function useLoans() {
  const api = useApi();
  return useQuery({
    queryKey: [...FINANCE_KEY, "loans"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/finance/loans", { schema: loanListSchema, signal })).data,
  });
}

export function useCategories() {
  const api = useApi();
  return useQuery({
    queryKey: [...FINANCE_KEY, "categories"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/finance/categories", { schema: categoryListSchema, signal })).data,
  });
}

export function useImportHistory() {
  const api = useApi();
  return useQuery({
    queryKey: ["imports", "history"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/imports", { schema: importHistorySchema, signal })).data,
  });
}

/** Loan terms (FR-FIN-10): EMI and rate, online-only. */
export function useLoanTerms() {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      key,
      emi,
      annualRatePct,
    }: {
      key: string;
      emi: string;
      annualRatePct: number | null;
    }) =>
      api.request(`/api/finance/loans/${encodeURIComponent(key)}/terms`, {
        method: "PUT",
        body: { emi, ...(annualRatePct !== null ? { annualRatePct } : {}) },
        schema: z.unknown(),
      }),
    // Not waited for: a form is done when the server has answered.
    onSettled: () => void client.invalidateQueries({ queryKey: FINANCE_KEY }),
  });
}

/** The CSV import (DESIGN §9.5): upload → preview → map categories → confirm. Online-only. */
export function useCsvImport() {
  const api = useApi();
  const client = useQueryClient();
  return {
    upload: useMutation({
      mutationFn: (file: { uri: string; name: string; mimeType: string }) => {
        const form = new FormData();
        // React Native's FormData takes a file by its uri; the web's File type doesn't describe it.
        form.append("file", {
          uri: file.uri,
          name: file.name,
          type: file.mimeType,
        } as unknown as Blob);
        return api
          .request("/api/imports/finance-clarity", {
            method: "POST",
            form,
            schema: csvPreviewSchema,
          })
          .then((r) => r.data);
      },
    }),
    map: useMutation({
      mutationFn: ({
        id,
        mappings,
      }: {
        id: string;
        mappings: { sourceName: string; categoryId: string }[];
      }) =>
        api
          .request(`/api/imports/${id}/mappings`, {
            method: "PATCH",
            body: { mappings },
            schema: csvPreviewSchema,
          })
          .then((r) => r.data),
    }),
    confirm: useMutation({
      mutationFn: ({ id, includeLikely }: { id: string; includeLikely: boolean }) =>
        api
          .request(`/api/imports/${id}/confirm`, {
            method: "POST",
            // Sent only when asked for: without it the server skips those rows.
            ...(includeLikely ? { body: { includeLikelyDuplicates: true } } : {}),
            schema: confirmSchema,
          })
          .then((r) => r.data),
      onSettled: () =>
        Promise.all([
          client.invalidateQueries({ queryKey: FINANCE_KEY }),
          client.invalidateQueries({ queryKey: ["imports"] }),
          client.invalidateQueries({ queryKey: ["board"] }),
        ]),
    }),
    discard: useMutation({
      mutationFn: (id: string) =>
        api.request(`/api/imports/${id}`, { method: "DELETE", schema: z.unknown() }),
    }),
  };
}
