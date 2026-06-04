"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  LearningCreateInput,
  LearningUpdateInput,
  LearningStatus,
  LearningType,
} from "@/lib/validations/learning";

export type { LearningStatus, LearningType };

export interface LearningItem {
  id: string;
  title: string;
  type: LearningType;
  status: LearningStatus;
  provider: string | null;
  url: string | null;
  notes: string | null;
  progress: number;
  totalUnits: number | null;
  doneUnits: number | null;
  level: string | null;
  startedAt: string | null;
  completedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Filters {
  status?: LearningStatus | "ALL";
  type?: LearningType | "ALL";
  includeArchived?: boolean;
}

export function useLearning(filters: Filters = {}) {
  const qp = new URLSearchParams();
  if (filters.status && filters.status !== "ALL") qp.set("status", filters.status);
  if (filters.type && filters.type !== "ALL") qp.set("type", filters.type);
  if (filters.includeArchived) qp.set("includeArchived", "1");
  const qs = qp.toString();
  return useQuery({
    queryKey: ["learning", filters],
    queryFn: () => api<LearningItem[]>(`/api/learning${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateLearning() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LearningCreateInput) =>
      api<LearningItem>("/api/learning", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["learning"] }),
  });
}

export function useUpdateLearning(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LearningUpdateInput) =>
      api<LearningItem>(`/api/learning/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["learning"] }),
  });
}

export function useDeleteLearning() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/learning/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["learning"] }),
  });
}
