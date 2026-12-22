import { todayIst } from "@/lib/dates";
import type { TaskView } from "@/lib/tasks";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { isTempId } from "~/lib/sync/temp-ids";
import { outboxStore } from "~/lib/store/database";
import { appDatabase } from "~/lib/store/open";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import {
  aiActionReasonSchema,
  pillarOptionsSchema,
  projectOptionsSchema,
  taskDetailSchema,
  taskListSchema,
} from "./schemas";
import { withWaitingDetail, withWaitingTasks, type TaskFilters } from "./waiting";

export const TASKS_KEY = ["tasks"] as const;
const PILLARS_KEY = ["pillars"] as const;

/** One task view (API §7.5), with this phone's waiting changes laid over it. */
export function useTaskList(view: TaskView, filters: TaskFilters, lingering: ReadonlySet<string>) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useInfiniteQuery({
    queryKey: [...TASKS_KEY, "list", view, filters],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ view });
      if (filters.pillarId) params.set("pillarId", filters.pillarId);
      if (filters.source) params.set("source", filters.source);
      if (pageParam) params.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/tasks?${params}`, {
        schema: taskListSchema,
        signal,
      });
      return {
        items: data,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  const today = todayIst();
  const rows = useMemo(
    () =>
      withWaitingTasks(
        query.data?.pages.flatMap((page) => page.items) ?? [],
        view,
        today,
        waiting,
        filters,
        lingering,
      ),
    [query.data, view, today, waiting, filters, lingering],
  );
  return { query, rows };
}

/**
 * The id the server gave an item made on this phone, once it has been sent;
 * any other id as it is. The temporary id stays valid for changes: the queue
 * swaps it when it sends them (ARCHITECTURE §19.5).
 */
function useServerId(id: string | null): string | null {
  const waiting = useWaitingChanges();
  const sent = isTempId(id) && !waiting.some((change) => change.createsId === id);
  const { data } = useQuery({
    queryKey: ["sync", "server-id", id],
    queryFn: async () => {
      const ids = await outboxStore(await appDatabase()).idMap();
      return (id && ids.get(id)) || null;
    },
    enabled: sent,
    gcTime: 0,
  });
  return (sent && data) || id;
}

/**
 * A task with its subtasks; a task made on this phone shows before the server
 * has it, and is followed to its real id once it's sent.
 */
export function useTask(openId: string | null) {
  const id = useServerId(openId);
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...TASKS_KEY, "detail", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/tasks/${id}`, { schema: taskDetailSchema, signal })).data,
    enabled: id !== null && !isTempId(id),
  });
  const today = todayIst();
  const task = useMemo(
    () => (id ? withWaitingDetail(query.data ?? null, id, today, waiting) : null),
    [id, query.data, today, waiting],
  );
  return { query, task };
}

export function usePillarOptions() {
  const api = useApi();
  return useQuery({
    queryKey: PILLARS_KEY,
    queryFn: async ({ signal }) =>
      (await api.request("/api/pillars", { schema: pillarOptionsSchema, signal })).data,
    staleTime: 5 * 60 * 1000,
  });
}

export function useProjectOptions() {
  const api = useApi();
  return useQuery({
    queryKey: ["projects", "options"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/projects", { schema: projectOptionsSchema, signal })).data,
    staleTime: 60 * 1000,
  });
}

/** Why the AI made a task, and undoing it (API §9). Online-only. */
export function useAiAction() {
  const api = useApi();
  const client = useQueryClient();
  const why = (actionId: string) =>
    api
      .request(`/api/ai-actions/${actionId}`, { schema: aiActionReasonSchema })
      .then((r) => r.data.reason);
  const undo = useMutation({
    mutationFn: (actionId: string) =>
      api.request(`/api/ai-actions/${actionId}/undo`, { method: "POST", schema: z.unknown() }),
    onSettled: () => client.invalidateQueries({ queryKey: TASKS_KEY }),
  });
  return { why, undo };
}
