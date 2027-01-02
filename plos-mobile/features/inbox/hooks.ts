import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi, useWaitingChanges } from "~/lib/sync/provider";
import { titleFrom } from "./long-note";
import { inboxItemSchema, inboxListSchema, type InboxView } from "./schemas";
import { withWaitingInbox, type InboxRow } from "./waiting";

export const INBOX_KEY = ["inbox"] as const;

/** One view of the Inbox (API §7.6), newest first, with this phone's waiting changes laid over it. */
export function useInboxList(view: InboxView) {
  const api = useApi();
  const waiting = useWaitingChanges();
  const query = useInfiniteQuery({
    queryKey: [...INBOX_KEY, "list", view],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const qs = new URLSearchParams({ state: view });
      if (pageParam) qs.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/inbox?${qs}`, {
        schema: inboxListSchema,
        signal,
      });
      return {
        items: data,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = useMemo(
    () => withWaitingInbox(query.data?.pages.flatMap((page) => page.items) ?? [], view, waiting),
    [query.data, view, waiting],
  );
  return { query, rows };
}

/**
 * All of the text of an item the list holds only the start of (API §7.6), its files,
 * or one a link names that the list doesn't have. The answer is saved with the
 * others, so a note opened once reads offline.
 */
export function useInboxItem(item: Pick<InboxRow, "id" | "truncated" | "attachmentCount">) {
  const api = useApi();
  return useQuery({
    queryKey: [...INBOX_KEY, "item", item.id],
    enabled: item.truncated === true || (item.attachmentCount ?? 0) > 0,
    queryFn: async ({ signal }) =>
      (await api.request(`/api/inbox/${item.id}`, { schema: inboxItemSchema, signal })).data,
  });
}

const convertedSchema = z.object({ inboxItem: inboxItemSchema }).passthrough();

/**
 * Turns an item into a task or a project idea (API §7.6). Online-only: the new
 * item is made by the server. Other lists are refreshed afterwards.
 */
export function useConvertInboxItem() {
  const create = useCreateRequest();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content, to }: { id: string; content: string; to: "TASK" | "PROJECT" }) =>
      create(
        `/api/inbox/${id}/convert`,
        { to, fields: { title: titleFrom(content) } },
        convertedSchema,
      ),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: INBOX_KEY }),
        client.invalidateQueries({ queryKey: ["tasks"] }),
        client.invalidateQueries({ queryKey: ["projects"] }),
      ]),
  });
}
