"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";

/** Settings → Data, System health and AI usage (API §7.2, §7.18). */
export interface HealthCheck {
  key:
    | "finance_import"
    | "planner_sync"
    | "scheduler"
    | "backup"
    | "ai"
    | "email"
    | "approvals"
    | "memories";
  status: "OK" | "WARN" | "OFF";
  at: string | null;
  count: number | null;
}

export interface Diagnostics {
  checks: HealthCheck[];
  lastTickAt: string | null;
  lastBackupAt: string | null;
  jobFailures: Array<{ job: string; errorCode: string | null; at: string }>;
  aiUsageThisMonth: {
    calls: number;
    tokensIn: number;
    tokensOut: number;
    costEstimate: string;
    /** False when the provider reported no cost, so `costEstimate` isn't a real 0. */
    costMeasured?: boolean;
  };
}

export interface UsageRow {
  feature: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costEstimate: string;
  costMeasured?: boolean;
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
      apiFetch<{ filesLeft: boolean }>("/api/account/delete", {
        method: "POST",
        body: { password, confirmation: "DELETE" },
      }),
  });
}

/** F1: Settings → System → AI model. */
export interface AiModelSetting {
  model: string | null;
  defaultModel: string | null;
  activeModel: string | null;
  configured: boolean;
}

const AI_MODEL_KEY = ["ai-model"] as const;

export function useAiModel() {
  return useQuery({
    queryKey: AI_MODEL_KEY,
    queryFn: () => apiFetch<AiModelSetting>("/api/ai/model"),
  });
}

export function useSaveAiModel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (model: string | null) =>
      apiFetch<AiModelSetting>("/api/ai/model", { method: "PUT", body: { model } }),
    onSuccess: (data) => client.setQueryData(AI_MODEL_KEY, data),
  });
}
