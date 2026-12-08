"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProjectStage, ProjectType } from "@/lib/projects";
import { apiFetch, apiFetchList } from "@/lib/query";
import type { Task } from "@/features/tasks/use-tasks";

/** Mirrors `ProjectDto` (src/server/projects/service.ts, API §7.6). */
export interface Project {
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  type: ProjectType;
  stage: ProjectStage;
  pillarId: string | null;
  milestones: string[];
  emoji: string | null;
  createdAt: string;
  updatedAt: string;
  taskCounts: { open: number; done: number };
}

export interface ProjectDetail extends Project {
  tasks: Task[];
}

export const PROJECTS_KEY = ["projects"] as const;

export function useProjectList(filters: { pillarId?: string } = {}) {
  return useQuery({
    queryKey: [...PROJECTS_KEY, "list", filters],
    queryFn: async () => {
      const qs = filters.pillarId ? `?pillarId=${filters.pillarId}` : "";
      const { data, meta } = await apiFetchList<Project[]>(`/api/projects${qs}`);
      return { items: data, focusCount: Number(meta.focusCount ?? 0) };
    },
  });
}

export function useProject(id: string) {
  return useQuery({
    queryKey: [...PROJECTS_KEY, "detail", id],
    queryFn: () => apiFetch<ProjectDetail>(`/api/projects/${id}`),
  });
}

/** Projects and tasks show each other's counts, so a change refreshes both. */
export function useRefreshProjects() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: PROJECTS_KEY }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
}
