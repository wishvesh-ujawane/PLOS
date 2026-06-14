"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { NudgeKind, NudgeSeverity, NudgeSource } from "@/lib/validations/nudge";

export interface Nudge {
  id: string;
  kind: NudgeKind;
  severity: NudgeSeverity;
  source: NudgeSource;
  title: string;
  body: string;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  dismissedAt: string | null;
  actedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenerateResult {
  created: number;
  skipped: number;
  total: number;
}

export function useNudges() {
  return useQuery({
    queryKey: ["nudges"],
    queryFn: () => api<Nudge[]>("/api/ai/nudges"),
  });
}

export function useGenerateNudges() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<GenerateResult>("/api/ai/nudges/generate", { method: "POST" }),
    onSuccess: (res) => {
      if (res.created > 0) qc.invalidateQueries({ queryKey: ["nudges"] });
    },
  });
}

export function useDismissNudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<Nudge>(`/api/ai/nudges/${id}/dismiss`, { method: "POST" }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["nudges"] });
      const prev = qc.getQueryData<Nudge[]>(["nudges"]);
      qc.setQueryData<Nudge[]>(["nudges"], (cur) =>
        (cur ?? []).filter((n) => n.id !== id),
      );
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["nudges"], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["nudges"] }),
  });
}

export function useActOnNudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<Nudge>(`/api/ai/nudges/${id}/act`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nudges"] }),
  });
}
