"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  BacklogCreateInput,
  BacklogUpdateInput,
} from "@/lib/validations/backlog";

export type BacklogStatus = "NEW" | "PICKED" | "IN_PROGRESS" | "SHIPPED" | "REJECTED";
export type BacklogSource = "CHAT" | "MANUAL";
export type BacklogPriority = "P1" | "P2" | "P3" | "P4";

export interface BacklogItem {
  id: string;
  title: string;
  description: string | null;
  area: string | null;
  status: BacklogStatus;
  priority: BacklogPriority;
  source: BacklogSource;
  sourceText: string | null;
  pickedAt: string | null;
  shippedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BacklogFilters {
  status?: BacklogStatus;
  area?: string;
  source?: BacklogSource;
  q?: string;
}

export function useBacklog(filters: BacklogFilters = {}) {
  const qp = new URLSearchParams();
  if (filters.status) qp.set("status", filters.status);
  if (filters.area) qp.set("area", filters.area);
  if (filters.source) qp.set("source", filters.source);
  if (filters.q) qp.set("q", filters.q);
  const qs = qp.toString();
  return useQuery({
    queryKey: ["backlog", filters],
    queryFn: () => api<BacklogItem[]>(`/api/backlog${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateBacklogItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BacklogCreateInput) =>
      api<BacklogItem>("/api/backlog", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["backlog"] }),
  });
}

export function useUpdateBacklogItem(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BacklogUpdateInput) =>
      api<BacklogItem>(`/api/backlog/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["backlog"] }),
  });
}

export function useDeleteBacklogItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true }>(`/api/backlog/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["backlog"] }),
  });
}
