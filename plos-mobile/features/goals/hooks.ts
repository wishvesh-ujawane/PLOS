import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { withWaitingEdits } from "~/lib/sync/overlay";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import { goalEdits, goalListSchema, withWaitingCriteria } from "./schemas";

export const GOALS_KEY = ["goals"] as const;

export function useGoals(includeArchived: boolean) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...GOALS_KEY, "list", { includeArchived }],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/goals${includeArchived ? "?includeArchived=true" : ""}`, {
          schema: goalListSchema,
          signal,
        })
      ).data,
  });
  const goals = useMemo(
    () => withWaitingCriteria(withWaitingEdits(query.data ?? [], waiting, goalEdits), waiting),
    [query.data, waiting],
  );
  return { query, goals };
}

/** The goal changes that need a connection (PRD FR-MOB-06). */
export function useGoalChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void client.invalidateQueries({ queryKey: GOALS_KEY });
  };
  const remove = (path: string) => api.request(path, { method: "DELETE", schema: z.unknown() });
  return {
    create: useMutation({
      mutationFn: (body: unknown) => create("/api/goals", body, z.unknown()),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => remove(`/api/goals/${id}`),
      onSettled: refresh,
    }),
    addCriterion: useMutation({
      mutationFn: ({ goalId, text }: { goalId: string; text: string }) =>
        create(`/api/goals/${goalId}/criteria`, { text }, z.unknown()),
      onSettled: refresh,
    }),
    removeCriterion: useMutation({
      mutationFn: (id: string) => remove(`/api/goal-criteria/${id}`),
      onSettled: refresh,
    }),
    plan: useMutation({
      mutationFn: (goalId: string) =>
        api
          .request(`/api/goals/${goalId}/plan`, {
            method: "POST",
            schema: z.object({
              proposals: z.array(z.unknown()),
              aiStatus: z.enum(["OK", "FALLBACK"]),
            }),
          })
          .then((r) => r.data),
      onSettled: () => client.invalidateQueries({ queryKey: ["approvals"] }),
    }),
  };
}
