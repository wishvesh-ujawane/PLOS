import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { APPROVALS_KEY } from "~/features/approvals/hooks";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi } from "~/lib/sync/provider";
import { memoryListSchema, memorySchema, type Memory } from "./schemas";

export const MEMORIES_KEY = ["memories"] as const;
const PAGE = 50;

export interface MemoryFilters {
  q?: string;
  status?: Memory["status"];
  kind?: Memory["kind"];
  pillarId?: string;
}

/** What PLOS remembers (API §7.15). Online-only (PRD FR-MOB-06); the last list still shows offline. */
export function useMemories(filters: MemoryFilters) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...MEMORIES_KEY, "list", filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE) });
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
      if (pageParam) params.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/memories?${params}`, {
        schema: memoryListSchema,
        signal,
      });
      return {
        items: data,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

type MemoryInput = { content: string; kind: Memory["kind"]; pillarId: string | null };

/** Every memory change refreshes the list and the Approvals count. */
export function useMemoryChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const onSettled = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: MEMORIES_KEY }),
      client.invalidateQueries({ queryKey: APPROVALS_KEY }),
    ]);
  };
  return {
    create: useMutation({
      mutationFn: async (input: MemoryInput) =>
        (await create("/api/memories", input, memorySchema)).data,
      onSettled,
    }),
    update: useMutation({
      mutationFn: async ({
        id,
        input,
      }: {
        id: string;
        input: Partial<MemoryInput> & { pinned?: boolean };
      }) =>
        (
          await api.request(`/api/memories/${id}`, {
            method: "PATCH",
            body: input,
            schema: memorySchema,
          })
        ).data,
      onSettled,
    }),
    remove: useMutation({
      mutationFn: async (id: string) =>
        (await api.request(`/api/memories/${id}`, { method: "DELETE", schema: z.null() })).data,
      onSettled,
    }),
    decide: useMutation({
      mutationFn: async ({ id, decision }: { id: string; decision: "approve" | "reject" }) =>
        (
          await api.request(`/api/memories/${id}/${decision}`, {
            method: "POST",
            schema: memorySchema,
          })
        ).data,
      onSettled,
    }),
  };
}
