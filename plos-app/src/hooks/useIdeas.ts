"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { IdeaCreateInput, IdeaUpdateInput } from "@/lib/validations/idea";

export interface IdeaItem {
  id: string;
  content: string;
  tags: string[];
  promotedToProjectId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Filters {
  tag?: string;
  q?: string;
  includeArchived?: boolean;
}

export function useIdeas(filters: Filters = {}) {
  const qp = new URLSearchParams();
  if (filters.tag) qp.set("tag", filters.tag);
  if (filters.q) qp.set("q", filters.q);
  if (filters.includeArchived) qp.set("includeArchived", "1");
  const qs = qp.toString();
  return useQuery({
    queryKey: ["ideas", filters],
    queryFn: () => api<IdeaItem[]>(`/api/ideas${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateIdea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: IdeaCreateInput) =>
      api<IdeaItem>("/api/ideas", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ideas"] }),
  });
}

export function useUpdateIdea(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: IdeaUpdateInput) =>
      api<IdeaItem>(`/api/ideas/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ideas"] }),
  });
}

export function useDeleteIdea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/ideas/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ideas"] }),
  });
}
