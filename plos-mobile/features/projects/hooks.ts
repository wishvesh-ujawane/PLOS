import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { withWaitingEdit, withWaitingEdits } from "~/lib/sync/overlay";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import {
  projectDetailSchema,
  projectEdits,
  projectListSchema,
  type ProjectDetail,
} from "./schemas";

export const PROJECTS_KEY = ["projects"] as const;

export function useProjectList() {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...PROJECTS_KEY, "list"],
    queryFn: async ({ signal }) => {
      const { data, meta } = await api.request("/api/projects", {
        schema: projectListSchema,
        signal,
      });
      return { items: data, focusCount: Number(meta?.focusCount ?? 0) };
    },
  });
  const items = useMemo(
    () => withWaitingEdits(query.data?.items ?? [], waiting, projectEdits),
    [query.data, waiting],
  );
  return { query, items };
}

export function useProject(id: string) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...PROJECTS_KEY, "detail", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/projects/${id}`, { schema: projectDetailSchema, signal })).data,
  });
  const project = useMemo(
    () => withWaitingEdit<ProjectDetail>(query.data, waiting, projectEdits),
    [query.data, waiting],
  );
  return { query, project };
}

/** Creating and deleting projects (online-only, PRD FR-MOB-06). */
export function useProjectChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: PROJECTS_KEY }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
  };
  return {
    create: useMutation({
      mutationFn: (body: unknown) =>
        create("/api/projects", body, z.object({ id: z.string() }).passthrough()),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        api.request(`/api/projects/${id}`, { method: "DELETE", schema: z.unknown() }),
      onSettled: refresh,
    }),
  };
}
