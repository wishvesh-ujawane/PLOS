import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useApi } from "~/lib/sync/provider";
import { habitListSchema, habitLogsSchema } from "./schemas";

export const HABITS_KEY = ["habits"] as const;

export function useHabitList(includeArchived: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: [...HABITS_KEY, "list", { includeArchived }],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/habits${includeArchived ? "?includeArchived=true" : ""}`, {
          schema: habitListSchema,
          signal,
        })
      ).data,
  });
}

/** Done days for every habit in a range (≤ 92 days). */
export function useHabitLogs(from: string, to: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...HABITS_KEY, "logs", from, to],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/habits/logs?from=${from}&to=${to}`, {
          schema: habitLogsSchema,
          signal,
        })
      ).data,
  });
}

/** Creating, editing, archiving and deleting habits (online-only, PRD FR-MOB-06). */
export function useHabitChanges() {
  const api = useApi();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: HABITS_KEY });
  const send = (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) =>
    api.request(path, { method, ...(body ? { body } : {}), schema: z.unknown() });
  return {
    create: useMutation({
      mutationFn: (body: unknown) => send("POST", "/api/habits", body),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: unknown }) =>
        send("PATCH", `/api/habits/${id}`, body),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => send("DELETE", `/api/habits/${id}`),
      onSettled: refresh,
    }),
  };
}
