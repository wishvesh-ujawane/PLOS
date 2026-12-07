"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  HabitCreateInput,
  HabitUpdateInput,
  HabitLogToggleInput,
  WorkMode,
} from "@/lib/validations/habit";

export type { WorkMode };

export interface HabitItem {
  id: string;
  title: string;
  description: string | null;
  workModes: WorkMode[];
  isRitual: boolean;
  ritualType: string | null;
  color: string | null;
  order: number;
  archivedAt: string | null;
  history: Array<{ date: string; completed: boolean }>;
  streak: number;
  completedToday: boolean;
}

export interface HabitsResponse {
  days: string[];
  habits: HabitItem[];
}

export function useHabits(days = 7) {
  return useQuery({
    queryKey: ["habits", { days }],
    queryFn: () => api<HabitsResponse>(`/api/habits?days=${days}`),
  });
}

export function useCreateHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HabitCreateInput) =>
      api<HabitItem>("/api/habits", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });
}

export function useUpdateHabit(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HabitUpdateInput) =>
      api<HabitItem>(`/api/habits/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });
}

export function useDeleteHabit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/habits/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });
}

export function useToggleHabitLog(habitId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HabitLogToggleInput) =>
      api(`/api/habits/${habitId}/log`, { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });
}
