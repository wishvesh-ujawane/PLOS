"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type { DailyPlanUpsertInput, EveningNote } from "@/lib/validations/dailyPlan";
import type { WorkMode } from "@/lib/validations/habit";

export interface DailyPlan {
  id: string;
  date: string;
  workMode: WorkMode;
  topPriorities: string[];
  morningNote: string | null;
  eveningNote: EveningNote | null;
  aiNudge: string | null;
}

export function useDailyPlan(date: string) {
  return useQuery({
    queryKey: ["daily-plan", date],
    queryFn: () => api<DailyPlan | null>(`/api/daily-plan?date=${date}`),
    enabled: !!date,
  });
}

export function useUpsertDailyPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DailyPlanUpsertInput) =>
      api<DailyPlan>("/api/daily-plan", { method: "PUT", body: input }),
    onSuccess: (plan) => {
      qc.invalidateQueries({ queryKey: ["daily-plan"] });
      if (plan?.date) {
        const day = typeof plan.date === "string" ? plan.date.slice(0, 10) : "";
        if (day) qc.invalidateQueries({ queryKey: ["daily-plan", day] });
      }
    },
  });
}
