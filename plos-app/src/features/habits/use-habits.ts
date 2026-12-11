"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RitualType, WorkMode } from "@/lib/habits";
import { apiFetch } from "@/lib/query";

/** Mirrors `HabitDto` (src/server/habits/service.ts, API §7.6). */
export interface Habit {
  id: string;
  title: string;
  description: string | null;
  pillarId: string | null;
  workModes: WorkMode[];
  ritualType: RitualType | null;
  /** ISO weekdays (1 = Monday); empty = every day. */
  daysOfWeek: number[];
  /** Minutes from IST midnight, or null. */
  timeMin: number | null;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  streak: number;
  doneToday: boolean;
  dueToday: boolean;
}

export const HABITS_KEY = ["habits"] as const;

export function useHabitList(includeArchived = false) {
  return useQuery({
    queryKey: [...HABITS_KEY, "list", { includeArchived }],
    queryFn: () =>
      apiFetch<Habit[]>(`/api/habits${includeArchived ? "?includeArchived=true" : ""}`),
  });
}

/** Done days for every habit in a range (≤ 92 days). */
export function useHabitLogs(from: string, to: string) {
  return useQuery({
    queryKey: [...HABITS_KEY, "logs", from, to],
    queryFn: () =>
      apiFetch<Array<{ habitId: string; date: string }>>(`/api/habits/logs?from=${from}&to=${to}`),
  });
}

export function useRefreshHabits() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: HABITS_KEY });
}
