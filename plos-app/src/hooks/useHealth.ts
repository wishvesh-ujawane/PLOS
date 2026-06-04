"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { HealthLogCreateInput, HealthType } from "@/lib/validations/health";

export type { HealthType };

export interface HealthSummary {
  days: string[];
  series: Record<HealthType, Record<string, number>>;
  today: {
    steps: number;
    sleep: number;
    water: number;
    workout: number;
    weight: number | null;
    mood: number | null;
  };
  totalLogs: number;
}

export function useHealthSummary(days = 7) {
  return useQuery({
    queryKey: ["health", "summary", days],
    queryFn: () => api<HealthSummary>(`/api/health?days=${days}`),
  });
}

export function useCreateHealthLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HealthLogCreateInput) =>
      api("/api/health", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["health"] }),
  });
}

export function useDeleteHealthLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/health/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["health"] }),
  });
}
