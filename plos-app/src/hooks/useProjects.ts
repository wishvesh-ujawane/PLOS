"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  ProjectCreateInput,
  ProjectUpdateInput,
  SubtaskCreateInput,
  SubtaskUpdateInput,
} from "@/lib/validations/project";

export type ProjectStatus = "ACTIVE" | "PAUSED" | "ARCHIVED" | "ABANDONED";
export type ProjectType = "OFFICIAL" | "PERSONAL";

export interface ProjectListItem {
  id: string;
  title: string;
  description: string | null;
  type: ProjectType;
  status: ProjectStatus;
  milestones: string[];
  notes: string | null;
  color: string | null;
  emoji: string | null;
  createdAt: string;
  updatedAt: string;
  progress: number;
  subtaskCount: number;
  subtaskDone: number;
  _count: { tasks: number; subtasks: number };
}

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
  order: number;
  projectId: string | null;
  taskId: string | null;
}

export interface ProjectDetail extends Omit<
  ProjectListItem,
  "progress" | "subtaskCount" | "subtaskDone" | "_count"
> {
  subtasks: SubTask[];
  tasks: Array<{ id: string; title: string; completed: boolean }>;
}

interface ListFilters {
  status?: ProjectStatus | "ALL";
  type?: ProjectType | "ALL";
}

export function useProjects(filters: ListFilters = {}) {
  const query = new URLSearchParams();
  if (filters.status && filters.status !== "ALL") query.set("status", filters.status);
  if (filters.type && filters.type !== "ALL") query.set("type", filters.type);
  const qs = query.toString();

  return useQuery({
    queryKey: ["projects", filters],
    queryFn: () => api<ProjectListItem[]>(`/api/projects${qs ? `?${qs}` : ""}`),
  });
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: ["project", id],
    queryFn: () => api<ProjectDetail>(`/api/projects/${id}`),
    enabled: !!id,
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProjectCreateInput) =>
      api<ProjectListItem>("/api/projects", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useUpdateProject(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProjectUpdateInput) =>
      api<ProjectListItem>(`/api/projects/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["project", id] });
    },
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });
}

export function useCreateSubtask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SubtaskCreateInput) =>
      api<SubTask>(`/api/projects/${projectId}/subtasks`, { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateSubtask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SubtaskUpdateInput }) =>
      api<SubTask>(`/api/subtasks/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useDeleteSubtask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/subtasks/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
