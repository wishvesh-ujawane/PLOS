import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { withWaitingEdit, withWaitingEdits } from "~/lib/sync/overlay";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import {
  businessDetailSchema,
  businessEdits,
  businessListSchema,
  secondIncomeSchema,
  withWaitingBusinessParts,
  type BusinessDetail,
  type BusinessSummary,
} from "./schemas";

export const BUSINESSES_KEY = ["businesses"] as const;

export function useBusinesses(archived: boolean) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...BUSINESSES_KEY, "list", { archived }],
    queryFn: async ({ signal }) => {
      const { data, meta } = await api.request(
        `/api/businesses${archived ? "?archived=true" : ""}`,
        {
          schema: businessListSchema,
          signal,
        },
      );
      const income = secondIncomeSchema.safeParse(meta?.secondIncome);
      return { items: data, secondIncome: income.success ? income.data : null };
    },
  });
  const items = useMemo(
    () => withWaitingEdits<BusinessSummary>(query.data?.items ?? [], waiting, businessEdits),
    [query.data, waiting],
  );
  return { query, items, secondIncome: query.data?.secondIncome ?? null };
}

export function useBusiness(id: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...BUSINESSES_KEY, "detail", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/businesses/${id}`, { schema: businessDetailSchema, signal })).data,
  });
  const business = useMemo(() => {
    const edited = withWaitingEdit<BusinessDetail>(query.data, waiting, businessEdits);
    return edited
      ? { ...withWaitingBusinessParts(edited, waiting), waiting: edited.waiting }
      : null;
  }, [query.data, waiting]);
  return { query, business };
}

/** Online-only business changes (PRD FR-MOB-06). */
export function useBusinessChanges(id: string | null) {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: BUSINESSES_KEY }),
      client.invalidateQueries({ queryKey: ["approvals"] }),
    ]);
  };
  const send = (method: "POST" | "DELETE", path: string, body?: unknown) =>
    api.request(path, { method, ...(body !== undefined ? { body } : {}), schema: z.unknown() });
  return {
    create: useMutation({
      mutationFn: (body: unknown) => create("/api/businesses", body, z.unknown()),
      onSettled: refresh,
    }),
    stage: useMutation({
      mutationFn: (stage: string) => send("POST", `/api/businesses/${id}/stage`, { stage }),
      onSettled: refresh,
    }),
    addChecklist: useMutation({
      mutationFn: (body: { stage: string; text: string }) =>
        create(`/api/businesses/${id}/checklist`, body, z.unknown()),
      onSettled: refresh,
    }),
    addKpi: useMutation({
      mutationFn: (body: { name: string; unit: string; target?: number }) =>
        create(`/api/businesses/${id}/kpis`, body, z.unknown()),
      onSettled: refresh,
    }),
    nextSteps: useMutation({
      mutationFn: () =>
        api
          .request(`/api/businesses/${id}/next-steps`, {
            method: "POST",
            schema: z.object({
              proposals: z.array(z.unknown()),
              aiStatus: z.enum(["OK", "FALLBACK"]),
            }),
          })
          .then((r) => r.data),
      onSettled: refresh,
    }),
  };
}
