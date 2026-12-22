"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PillarKey } from "@/lib/pillars";
import { apiFetch, apiFetchList, queryKeys, refreshAfter } from "@/lib/query";
import type { Priority, RepeatRule, TaskSource, TaskView } from "@/lib/tasks";

/** Mirrors `TaskDto` / `SubtaskDto` (src/server/tasks/service.ts, API §7.5). */
export interface Task {
  id: string;
  title: string;
  notes: string | null;
  priority: Priority;
  dueDate: string | null;
  plannedFor: string | null;
  estimateMin: number | null;
  repeatRule: RepeatRule;
  completedAt: string | null;
  sortOrder: number;
  source: TaskSource;
  pillarId: string | null;
  projectId: string | null;
  goalId: string | null;
  /** Optional until the Android app's answer schema names it (the API always sends it). */
  businessId?: string | null;
  personId: string | null;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
  aiBadge: { actionId: string; undoUntil: string } | null;
  subtaskCounts: { done: number; total: number };
  project: { id: string; title: string } | null;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  completedAt: string | null;
  sortOrder: number;
}

export interface TaskDetail extends Task {
  subtasks: Subtask[];
}

export interface TaskFilters {
  pillarId?: string;
  source?: TaskSource;
}

export interface PillarOption {
  id: string;
  key: PillarKey;
  name: string;
}

export interface ProjectOption {
  id: string;
  title: string;
}

export const TASKS_KEY = ["tasks"] as const;

function listUrl(view: TaskView, filters: TaskFilters, cursor: string | null): string {
  const params = new URLSearchParams({ view });
  if (filters.pillarId) params.set("pillarId", filters.pillarId);
  if (filters.source) params.set("source", filters.source);
  if (cursor) params.set("cursor", cursor);
  return `/api/tasks?${params}`;
}

/** One task view, paginated with "Load more" (API §6). */
export function useTaskList(view: TaskView, filters: TaskFilters = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.taskList(view, filters),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, meta } = await apiFetchList<Task[]>(listUrl(view, filters, pageParam));
      return {
        items: data,
        nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

const taskQuery = (id: string | null) => ({
  queryKey: [...TASKS_KEY, "detail", id],
  queryFn: () => apiFetch<TaskDetail>(`/api/tasks/${id}`),
});

export function useTask(id: string | null) {
  return useQuery({ ...taskQuery(id), enabled: id !== null });
}

/** Fetches this task again, whichever one is on screen by then. */
export function useReloadTask(id: string) {
  const client = useQueryClient();
  return () => client.fetchQuery({ ...taskQuery(id), staleTime: 0 });
}

export function usePillarOptions() {
  return useQuery({
    queryKey: queryKeys.pillars(),
    queryFn: () => apiFetch<PillarOption[]>("/api/pillars"),
    staleTime: 5 * 60 * 1000,
  });
}

/** v1 projects list (rebuilt in 6.2); only id and title are used here. */
export function useProjectOptions() {
  return useQuery({
    queryKey: ["projects", "options"],
    queryFn: () => apiFetch<ProjectOption[]>("/api/projects"),
    staleTime: 60 * 1000,
  });
}

/** Goals a task can be linked to: open ones, plus the one it already has. */
export function useGoalOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["goals", "options"],
    queryFn: () =>
      apiFetch<Array<{ id: string; title: string; completedAt: string | null }>>("/api/goals"),
    enabled,
  });
}

export function useRefreshTasks() {
  const client = useQueryClient();
  return () => refreshAfter(client, "tasks");
}
