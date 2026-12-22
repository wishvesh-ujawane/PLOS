"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Approval } from "@/features/approvals/use-approvals";
import type { HealthMetric } from "@/lib/health";
import { apiFetch, refreshAfter } from "@/lib/query";

/** Mirrors the DTOs in src/server/health (API §7.13). */
export interface CheckIn {
  date: string;
  sleepHours: number | null;
  steps: number | null;
  workoutMin: number | null;
  workoutType: string | null;
  weightKg: number | null;
  waterL: number | null;
  mood: number | null;
  energy: number | null;
  logged: boolean;
}

export interface Trend {
  points: Array<{ date: string; value: number }>;
  average: number | null;
  streak?: number;
}

export interface Medication {
  id: string;
  name: string;
  dose: string;
  timesMin: number[];
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  active: boolean;
  notes: string | null;
  /** Missing in what an older phone app has saved. */
  updatedAt?: string;
}

export interface Dose {
  medicationId: string;
  name: string;
  dose: string;
  scheduledFor: string;
  timeMin: number;
  status: "TAKEN" | "SKIPPED" | "MISSED" | null;
}

export interface Checkup {
  id: string;
  type: string;
  intervalMonths: number | null;
  lastDoneOn: string | null;
  nextDueOn: string | null;
  notes: string | null;
  updatedAt?: string;
}

export const HEALTH_KEY = ["health"] as const;

export function useCheckIn(date: string) {
  return useQuery({
    queryKey: [...HEALTH_KEY, "check-in", date],
    queryFn: () => apiFetch<CheckIn>(`/api/health/check-in/${date}`),
  });
}

export function useTrend(metric: HealthMetric, days: 7 | 30) {
  return useQuery({
    queryKey: [...HEALTH_KEY, "trend", metric, days],
    queryFn: () => apiFetch<Trend>(`/api/health/trends?metric=${metric}&days=${days}`),
  });
}

export function useMedications() {
  return useQuery({
    queryKey: [...HEALTH_KEY, "medications"],
    queryFn: () => apiFetch<Medication[]>("/api/medications"),
  });
}

export function useDoses(date: string) {
  return useQuery({
    queryKey: [...HEALTH_KEY, "doses", date],
    queryFn: () => apiFetch<Dose[]>(`/api/medications/doses?date=${date}`),
  });
}

export function useCheckups() {
  return useQuery({
    queryKey: [...HEALTH_KEY, "checkups"],
    queryFn: () => apiFetch<Checkup[]>("/api/checkups"),
  });
}

/** The health coach's steps waiting for a decision (FR-HLT-05). */
export function useHealthCoach() {
  return useQuery({
    queryKey: [...HEALTH_KEY, "coach"],
    queryFn: () => apiFetch<{ proposals: Approval[] }>("/api/health/coach"),
  });
}

export function useRefreshHealth() {
  const client = useQueryClient();
  return () => refreshAfter(client, "health");
}
