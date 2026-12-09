"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BusinessStage, BusinessStatus, BusinessType } from "@/lib/businesses";
import { apiFetch, apiFetchList } from "@/lib/query";

/** Mirrors the DTOs in src/server/businesses (API §7.12). */
export interface Business {
  id: string;
  name: string;
  slug: string;
  url: string | null;
  type: BusinessType;
  stage: BusinessStage;
  pitch: string | null;
  northStarKpiId: string | null;
  revenueTarget: string | null;
  status: BusinessStatus;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KpiEntry {
  weekStart: string;
  value: number;
}

export interface Kpi {
  id: string;
  businessId: string;
  name: string;
  unit: string;
  target: number | null;
  sortOrder: number;
  archivedAt: string | null;
  entries: KpiEntry[];
}

export interface BusinessSummary extends Business {
  northStar: {
    kpiId: string;
    name: string;
    unit: string;
    value: number | null;
    target: number | null;
    points: KpiEntry[];
  } | null;
  incomeLast30: string;
  profitLast30: string;
  lastActivityAt: string | null;
}

export interface ChecklistItem {
  id: string;
  businessId: string;
  stage: BusinessStage;
  text: string;
  doneAt: string | null;
  sortOrder: number;
}

export interface BusinessDetail extends Business {
  checklist: ChecklistItem[];
  kpis: Kpi[];
  profitAndLoss: Array<{ month: string; income: string; expenses: string; profit: string }>;
  projects: Array<{ id: string; title: string; stage: string }>;
  tasks: Array<{ id: string; title: string; dueDate: string | null }>;
  lastActivityAt: string | null;
}

export interface SecondIncome {
  last30Days: string;
  target: string | null;
}

export const BUSINESSES_KEY = ["businesses"] as const;

export function useBusinesses(archived = false) {
  return useQuery({
    queryKey: [...BUSINESSES_KEY, "list", { archived }],
    queryFn: async () => {
      const { data, meta } = await apiFetchList<BusinessSummary[]>(
        `/api/businesses${archived ? "?archived=true" : ""}`,
      );
      // This list's envelope carries `meta.secondIncome` (API §7.12).
      return { items: data, secondIncome: meta.secondIncome as SecondIncome };
    },
  });
}

export function useBusiness(id: string) {
  return useQuery({
    queryKey: [...BUSINESSES_KEY, "detail", id],
    queryFn: () => apiFetch<BusinessDetail>(`/api/businesses/${id}`),
  });
}

/** Refreshes everything a business change can affect (lists, detail, Board tile). */
export function useRefreshBusinesses() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: BUSINESSES_KEY }),
      client.invalidateQueries({ queryKey: ["board"] }),
    ]);
}
