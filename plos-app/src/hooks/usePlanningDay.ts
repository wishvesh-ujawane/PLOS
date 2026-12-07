"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  DayResponse,
  MergedBlockResponse,
  PlannerPatchAction,
} from "@/lib/validations/planning";

export type PlanningDay = DayResponse;
export type PlanningBlock = MergedBlockResponse;

/* -------------------------------------------------------------------------- */
/* Merged day (template + per-date overrides + priorities)                     */
/* -------------------------------------------------------------------------- */

export function usePlanningDay(date: string) {
  return useQuery({
    queryKey: ["planning-day", date],
    queryFn: () => api<PlanningDay>(`/api/planning/day?date=${date}`),
    enabled: !!date,
  });
}

/* -------------------------------------------------------------------------- */
/* AI planner patch — single-turn edit                                         */
/* -------------------------------------------------------------------------- */

export interface PatchResult {
  date: string;
  reply: string;
  actions: PlannerPatchAction[];
  rejections: string[];
  applied: {
    created: string[];
    moved: string[];
    prioritiesUpdated: boolean;
  };
  blocks: PlanningBlock[];
  topPriorities: string[];
}

export function usePlannerPatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { date: string; message: string }) =>
      api<PatchResult>("/api/ai/planner-patch", {
        method: "POST",
        body: input,
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["planning-day", vars.date] });
      qc.invalidateQueries({ queryKey: ["time-blocks", vars.date] });
      qc.invalidateQueries({ queryKey: ["daily-plan", vars.date] });
    },
  });
}
