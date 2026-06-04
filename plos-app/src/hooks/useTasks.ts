"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { TaskCreateInput, TaskUpdateInput, TaskView, Priority } from "@/lib/validations/task";

export type { TaskView, Priority };

export interface TaskListItem {
  id: string;
  title: string;
  notes: string | null;
  priority: Priority;
  dueDate: string | null;
  todayFlag: boolean;
  completed: boolean;
  completedAt: string | null;
  order: number;
  createdAt: string;
  updatedAt: string;
  projectId: string | null;
  project: { id: string; title: string; emoji: string | null; color: string | null } | null;
  _count: { subtasks: number };
}

interface ListFilters {
  view?: TaskView;
  priority?: Priority | "ALL";
  projectId?: string;
  q?: string;
}

export function useTasks(filters: ListFilters = {}) {
  const qp = new URLSearchParams();
  if (filters.view) qp.set("view", filters.view);
  if (filters.priority && filters.priority !== "ALL") qp.set("priority", filters.priority);
  if (filters.projectId) qp.set("projectId", filters.projectId);
  if (filters.q) qp.set("q", filters.q);
  const qs = qp.toString();

  return useQuery({
    queryKey: ["tasks", filters],
    queryFn: () => api<TaskListItem[]>(`/api/tasks${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskCreateInput) =>
      api<TaskListItem>("/api/tasks", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useUpdateTask(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskUpdateInput) =>
      api<TaskListItem>(`/api/tasks/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}
