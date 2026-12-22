import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import { withWaitingBlocks } from "./offline";
import { daySchema, proposalSchema } from "./schemas";

export const PLANNING_KEY = ["planning"] as const;

/** One day's plan (API §7.8). The server makes it from the template the first time. */
export function useDay(date: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...PLANNING_KEY, "day", date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/planning/days/${date}`, { schema: daySchema, signal })).data,
  });
  const blocks = useMemo(
    () => (query.data ? withWaitingBlocks(query.data.blocks, waiting) : []),
    [query.data, waiting],
  );
  return { query, blocks };
}

/** The online-only planning changes (PRD FR-MOB-06). Each refreshes the plan and the Board. */
export function usePlanningChanges(date: string) {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: PLANNING_KEY }),
      client.invalidateQueries({ queryKey: ["board"] }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
  };
  const send = <T>(
    method: "POST" | "PUT" | "DELETE",
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ) =>
    api
      .request(path, { method, schema, ...(body !== undefined ? { body } : {}) })
      .then((r) => r.data);
  const day = `/api/planning/days/${date}`;
  return {
    workMode: useMutation({
      mutationFn: (workMode: string) => send("PUT", `${day}/work-mode`, z.unknown(), { workMode }),
      onSettled: refresh,
    }),
    reset: useMutation({
      mutationFn: () => send("POST", `${day}/reset`, z.unknown(), {}),
      onSettled: refresh,
    }),
    addBlock: useMutation({
      mutationFn: (body: unknown) => create(`${day}/blocks`, body, z.unknown()),
      onSettled: refresh,
    }),
    removeBlock: useMutation({
      mutationFn: (id: string) => send("DELETE", `/api/planning/blocks/${id}`, z.unknown()),
      onSettled: refresh,
    }),
    schedule: useMutation({
      mutationFn: (body: { taskId: string; startMin: number; endMin: number }) =>
        create(`${day}/schedule-task`, body, z.unknown()),
      onSettled: refresh,
    }),
    fill: useMutation({
      mutationFn: () => send("POST", `${day}/fill`, proposalSchema, {}),
    }),
    replan: useMutation({
      mutationFn: () => send("POST", `${day}/replan`, proposalSchema, { scope: "DAY" }),
    }),
    apply: useMutation({
      mutationFn: ({ proposalId, changeIds }: { proposalId: string; changeIds: string[] }) =>
        send("POST", `/api/planning/proposals/${proposalId}/apply`, z.unknown(), { changeIds }),
      onSettled: refresh,
    }),
  };
}
