"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, queryKeys } from "@/lib/query";

/** Mirrors `NudgeDto` (src/server/nudges/service.ts). */
export interface Nudge {
  id: string;
  kind: string;
  pillarId: string | null;
  severity: "INFO" | "WARN" | "ALERT";
  source: "SYSTEM" | "AI";
  title: string;
  body: string;
  linkUrl: string | null;
  entityType: string | null;
  entityId: string | null;
  dismissedAt: string | null;
  actedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

const NUDGES_KEY = queryKeys.list("nudges");

export function useNudges() {
  return useQuery({
    queryKey: NUDGES_KEY,
    queryFn: () => apiFetch<Nudge[]>("/api/nudges"),
  });
}

export function useDismissNudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<Nudge>(`/api/nudges/${id}/dismiss`, { method: "POST" }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: NUDGES_KEY });
      const prev = qc.getQueryData<Nudge[]>(NUDGES_KEY);
      qc.setQueryData<Nudge[]>(NUDGES_KEY, (cur) => (cur ?? []).filter((n) => n.id !== id));
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(NUDGES_KEY, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: NUDGES_KEY }),
  });
}

export function useActOnNudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<Nudge>(`/api/nudges/${id}/act`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: NUDGES_KEY }),
  });
}
