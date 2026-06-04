"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  GoalCreateInput,
  GoalUpdateInput,
  GoalCategory,
  GoalHorizon,
} from "@/lib/validations/goal";

export type { GoalCategory, GoalHorizon };

export interface GoalItem {
  id: string;
  title: string;
  description: string | null;
  category: GoalCategory;
  horizon: GoalHorizon;
  targetDate: string | null;
  progress: number;
  unit: string | null;
  targetValue: number | null;
  currentValue: number | null;
  milestones: string[];
  completedAt: string | null;
  archivedAt: string | null;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Filters {
  category?: GoalCategory | "ALL";
  horizon?: GoalHorizon | "ALL";
  includeArchived?: boolean;
}

export function useGoals(filters: Filters = {}) {
  const qp = new URLSearchParams();
  if (filters.category && filters.category !== "ALL") qp.set("category", filters.category);
  if (filters.horizon && filters.horizon !== "ALL") qp.set("horizon", filters.horizon);
  if (filters.includeArchived) qp.set("includeArchived", "1");
  const qs = qp.toString();
  return useQuery({
    queryKey: ["goals", filters],
    queryFn: () => api<GoalItem[]>(`/api/goals${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: GoalCreateInput) =>
      api<GoalItem>("/api/goals", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useUpdateGoal(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: GoalUpdateInput) =>
      api<GoalItem>(`/api/goals/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/goals/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}
