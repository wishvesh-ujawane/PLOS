import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useSaveEdit } from "~/features/shared/use-save-edit";
import { useApi } from "~/lib/sync/provider";
import { habitListSchema, habitLogsSchema, type Habit } from "./schemas";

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

/**
 * Done days for every habit in a range (≤ 92 days). On a day whose range was
 * never loaded (after midnight, offline), what earlier ranges said still shows.
 */
export function useHabitLogs(from: string, to: string) {
  const api = useApi();
  const client = useQueryClient();
  return useQuery<z.infer<typeof habitLogsSchema>>({
    queryKey: [...HABITS_KEY, "logs", from, to],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/habits/logs?from=${from}&to=${to}`, {
          schema: habitLogsSchema,
          signal,
        })
      ).data,
    placeholderData: () =>
      client
        .getQueriesData<z.infer<typeof habitLogsSchema>>({ queryKey: [...HABITS_KEY, "logs"] })
        .flatMap(([, logs]) => logs ?? []),
  });
}

/** Creating, editing, archiving and deleting habits (online-only, PRD FR-MOB-06). */
export function useHabitChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const saveEdit = useSaveEdit();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void client.invalidateQueries({ queryKey: HABITS_KEY });
  };
  const send = (method: "PATCH" | "DELETE", path: string, body?: unknown) =>
    api.request(path, { method, ...(body ? { body } : {}), schema: z.unknown() });
  return {
    create: useMutation({
      mutationFn: (body: unknown) => create("/api/habits", body, z.unknown()),
      onSettled: refresh,
    }),
    /** Saves the edit form; `from` is the habit as the form showed it. */
    edit: useMutation({
      mutationFn: ({ from, body }: { from: Habit; body: object }) =>
        saveEdit(`/api/habits/${from.id}`, from, body),
      onSettled: refresh,
    }),
    /** Archives or restores: a quick action, applied to whatever is there. */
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
