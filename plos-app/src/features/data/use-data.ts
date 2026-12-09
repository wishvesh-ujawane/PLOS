"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";

/** Settings → Data, Diagnostics and AI usage (API §7.2, §7.18). */
export interface Diagnostics {
  lastTickAt: string | null;
  lastBackupAt: string | null;
  jobFailures: Array<{ job: string; errorCode: string | null; at: string }>;
  aiUsageThisMonth: { calls: number; tokensIn: number; tokensOut: number; costEstimate: string };
}

export interface UsageRow {
  feature: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costEstimate: string;
}

export const EXPORT_URL = "/api/data/export";

export function useDiagnostics() {
  return useQuery({
    queryKey: ["diagnostics"],
    queryFn: () => apiFetch<Diagnostics>("/api/diagnostics"),
  });
}

export function useAiUsage(month: string) {
  return useQuery({
    queryKey: ["ai-usage", month],
    queryFn: () => apiFetch<{ month: string; rows: UsageRow[] }>(`/api/ai-usage?month=${month}`),
  });
}

export function useRestore() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("file", file);
      form.set("confirmation", "RESTORE");
      return apiFetch<{ restoredCounts: Record<string, number> }>("/api/data/restore", {
        method: "POST",
        body: form,
      });
    },
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: (password: string) =>
      apiFetch("/api/account/delete", {
        method: "POST",
        body: { password, confirmation: "DELETE" },
      }),
  });
}
