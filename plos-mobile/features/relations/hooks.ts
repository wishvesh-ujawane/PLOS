import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { withWaitingEdit, withWaitingEdits } from "~/lib/sync/overlay";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import {
  peopleSchema,
  personDetailSchema,
  personEdits,
  upcomingSchema,
  withWaitingContacts,
  type PersonDetail,
} from "./schemas";

export const PEOPLE_KEY = ["people"] as const;

export function usePeople(archived: boolean) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...PEOPLE_KEY, "list", { archived }],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/people${archived ? "?archived=true" : ""}`, {
          schema: peopleSchema,
          signal,
        })
      ).data,
  });
  const people = useMemo(
    () =>
      withWaitingEdits(query.data ?? [], waiting, personEdits).map((p) =>
        withWaitingContacts(p, waiting),
      ),
    [query.data, waiting],
  );
  return { query, people };
}

export function usePerson(id: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...PEOPLE_KEY, "detail", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/people/${id}`, { schema: personDetailSchema, signal })).data,
  });
  const person = useMemo(() => {
    const edited = withWaitingEdit<PersonDetail>(query.data, waiting, personEdits);
    return edited ? withWaitingContacts(edited, waiting) : null;
  }, [query.data, waiting]);
  return { query, person };
}

export function useUpcomingKeyDates(days: 14 | 30) {
  const api = useApi();
  return useQuery({
    queryKey: ["key-dates", "upcoming", days],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/key-dates/upcoming?days=${days}`, {
          schema: upcomingSchema,
          signal,
        })
      ).data,
  });
}

/** Adding and deleting people and key dates (online-only, PRD FR-MOB-06). */
export function useRelationsChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: PEOPLE_KEY }),
      client.invalidateQueries({ queryKey: ["key-dates"] }),
      client.invalidateQueries({ queryKey: ["board"] }),
    ]);
  };
  const remove = (path: string) => api.request(path, { method: "DELETE", schema: z.unknown() });
  return {
    addPerson: useMutation({
      mutationFn: (body: unknown) => create("/api/people", body, z.unknown()),
      onSettled: refresh,
    }),
    removePerson: useMutation({
      mutationFn: (id: string) => remove(`/api/people/${id}`),
      onSettled: refresh,
    }),
    addKeyDate: useMutation({
      mutationFn: (body: unknown) => create("/api/key-dates", body, z.unknown()),
      onSettled: refresh,
    }),
    removeKeyDate: useMutation({
      mutationFn: (id: string) => remove(`/api/key-dates/${id}`),
      onSettled: refresh,
    }),
  };
}
