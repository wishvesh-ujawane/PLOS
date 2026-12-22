import type { HealthMetric } from "@/lib/health";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { documentWithWaiting } from "~/features/journal/waiting";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import {
  checkInSchema,
  checkupListSchema,
  doseListSchema,
  medicationListSchema,
  trendSchema,
  withWaitingDoses,
  type CheckIn,
} from "./schemas";

export const HEALTH_KEY = ["health"] as const;

/** One day's check-in with this phone's unsent save over it. */
export function useCheckIn(date: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...HEALTH_KEY, "check-in", date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/health/check-in/${date}`, { schema: checkInSchema, signal })).data,
  });
  const checkIn = useMemo(() => {
    const empty: CheckIn = {
      date,
      sleepHours: null,
      steps: null,
      workoutMin: null,
      workoutType: null,
      weightKg: null,
      waterL: null,
      mood: null,
      energy: null,
      logged: false,
    };
    return documentWithWaiting(query.data ?? null, `/api/health/check-in/${date}`, waiting, empty);
  }, [query.data, date, waiting]);
  return { query, checkIn: checkIn.value, waiting: checkIn.waiting };
}

export function useTrend(metric: HealthMetric, days: 7 | 30) {
  const api = useApi();
  return useQuery({
    queryKey: [...HEALTH_KEY, "trend", metric, days],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/health/trends?metric=${metric}&days=${days}`, {
          schema: trendSchema,
          signal,
        })
      ).data,
  });
}

export function useDoses(date: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...HEALTH_KEY, "doses", date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/medications/doses?date=${date}`, { schema: doseListSchema, signal }))
        .data,
  });
  const doses = useMemo(() => withWaitingDoses(query.data ?? [], waiting), [query.data, waiting]);
  return { query, doses };
}

export function useMedications() {
  const api = useApi();
  return useQuery({
    queryKey: [...HEALTH_KEY, "medications"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/medications", { schema: medicationListSchema, signal })).data,
  });
}

export function useCheckups() {
  const api = useApi();
  return useQuery({
    queryKey: [...HEALTH_KEY, "checkups"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/checkups", { schema: checkupListSchema, signal })).data,
  });
}

/** Medicines and checkups: added, edited and marked done online (PRD FR-MOB-06). */
export function useHealthChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: HEALTH_KEY });
  const send = (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) =>
    api.request(path, { method, ...(body !== undefined ? { body } : {}), schema: z.unknown() });
  return {
    saveMedication: useMutation({
      mutationFn: ({ id, body }: { id: string | null; body: unknown }) =>
        id
          ? send("PATCH", `/api/medications/${id}`, body)
          : create("/api/medications", body, z.unknown()),
      onSettled: refresh,
    }),
    saveCheckup: useMutation({
      mutationFn: ({ id, body }: { id: string | null; body: unknown }) =>
        id
          ? send("PATCH", `/api/checkups/${id}`, body)
          : create("/api/checkups", body, z.unknown()),
      onSettled: refresh,
    }),
    checkupDone: useMutation({
      mutationFn: ({ id, doneOn }: { id: string; doneOn: string }) =>
        send("POST", `/api/checkups/${id}/done`, { doneOn }),
      onSettled: refresh,
    }),
  };
}
