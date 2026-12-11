"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query";

/** Settings → Success metrics (PRD §16, API §7.2 `GET /api/metrics`). */
export type MetricKey =
  | "board_days"
  | "checkins"
  | "reviews"
  | "ai_suggestions"
  | "tier1_undone"
  | "memories_approved"
  | "pillar_coverage"
  | "finance_totals"
  | "finance_reimport"
  | "business_kpis"
  | "workouts"
  | "key_date_reminders"
  | "board_speed"
  | "privacy"
  | "regressions"
  | "planning_days"
  | "planner_duplicates";

export type MetricStatus = "ON_TARGET" | "BELOW" | "NO_DATA" | "OUTSIDE";

export interface WeekFigure {
  week: number;
  start: string;
  value: number;
  complete: boolean;
}

export interface Metric {
  key: MetricKey;
  status: MetricStatus;
  value: number | null;
  total: number | null;
  weeks?: WeekFigure[];
  missing?: string[];
}

export interface SuccessMetrics {
  window: { start: string; end: string; today: string; week: number | null; finished: boolean };
  metrics: Metric[];
}

export function useSuccessMetrics() {
  return useQuery({
    queryKey: ["success-metrics"],
    queryFn: () => apiFetch<SuccessMetrics>("/api/metrics"),
  });
}
