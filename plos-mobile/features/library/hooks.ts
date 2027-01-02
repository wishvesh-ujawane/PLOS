import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import type { NoteCreateInput } from "@/lib/validations/note";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useServerId } from "~/features/shared/use-server-id";
import { useApi, useSyncStatus, useWaitingChanges } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";
import { notePageSchema, noteSchema, type Note, type NotePage } from "./schemas";
import {
  queryWords,
  storedNotes,
  withWaitingNote,
  withWaitingNotes,
  type LibraryView,
} from "./waiting";

export const NOTES_KEY = ["notes"] as const;

/** The web's pause before asking. */
const PAUSE_MS = 250;
/** Shorter searches aren't sent (as on the web). */
const SEARCH_MIN = 2;

type Pages = InfiniteData<NotePage, string | null>;

function savedRows(client: QueryClient): Note[] {
  return storedNotes(
    client
      .getQueriesData<Pages>({ queryKey: [...NOTES_KEY, "list"] })
      .flatMap(([, data]) => data?.pages.flatMap((page) => page.items) ?? []),
    client
      .getQueriesData<Note>({ queryKey: [...NOTES_KEY, "item"] })
      .flatMap(([, data]) => (data ? [data] : [])),
  );
}

/** A deleted item's text doesn't stay in the saved copy. */
export function forgetNote(client: QueryClient, id: string) {
  client.removeQueries({ queryKey: [...NOTES_KEY, "item", id] });
  client.setQueriesData<Pages>({ queryKey: [...NOTES_KEY, "list"] }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.filter((note) => note.id !== id),
          })),
        }
      : data,
  );
}

/**
 * The Library list (API §7.6b) with this phone's waiting changes laid over it.
 * Online, a search is the server's; offline, what is saved is searched.
 */
export function useNoteList(view: LibraryView, typed: string) {
  const api = useApi();
  const client = useQueryClient();
  const waiting = useWaitingChanges();
  const { online } = useSyncStatus();
  const [paused, setPaused] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setPaused(typed), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const sent = online && paused.length >= SEARCH_MIN && typed !== "" ? paused : "";

  const query = useInfiniteQuery({
    queryKey: [...NOTES_KEY, "list", view, sent],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (view !== "ALL") params.set("kind", view);
      if (sent) params.set("q", sent);
      if (pageParam) params.set("cursor", pageParam);
      return (await api.request(`/api/notes?${params}`, { schema: notePageSchema, signal })).data;
    },
    getNextPageParam: (last) => last.nextCursor,
    // What was typed isn't kept once it's off screen.
    ...(sent ? { gcTime: 0 } : {}),
  });

  const offlineSearch = !online && typed !== "";
  const listed = query.data?.pages.flatMap((page) => page.items);
  // A view never loaded is filled from what other views saved.
  const fromSaved = offlineSearch || (!online && listed === undefined);
  const saved = fromSaved ? savedRows(client) : null;
  const rows = withWaitingNotes(saved ?? listed ?? [], waiting, {
    view,
    words: queryWords(offlineSearch ? typed : sent),
    filterAll: fromSaved,
  });
  const known = listed !== undefined || rows.length > 0 || (saved?.length ?? 0) > 0;
  return { query, rows: known ? rows : undefined, offlineSearch };
}

/**
 * One item with all of its text and its files. The answer is saved with the
 * others, so an item opened once reads offline; until then the list's start of it
 * shows.
 */
export function useNote(openId: string | null) {
  const id = useServerId(openId);
  const api = useApi();
  const client = useQueryClient();
  const waiting = useWaitingChanges();
  const query = useQuery({
    queryKey: [...NOTES_KEY, "item", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/notes/${id}`, { schema: noteSchema, signal })).data,
    enabled: id !== null && !isTempId(id),
  });
  const saved = query.data ?? (id ? savedRows(client).find((n) => n.id === id) : undefined);
  const note = useMemo(
    () => (id ? withWaitingNote(saved ?? null, id, waiting) : null),
    [id, saved, waiting],
  );
  return { query, note };
}

const convertedSchema = z.object({ inboxItem: z.object({ id: z.string() }) });

/**
 * "To Library" (API §7.6): online-only, because the server moves the item's files
 * with it. The answer is only a preview of the new item, so it isn't kept.
 */
export function useToLibrary() {
  const create = useCreateRequest();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fields }: { id: string; fields: NoteCreateInput }) =>
      create(`/api/inbox/${id}/convert`, { to: "NOTE", fields }, convertedSchema),
    onSettled: () => {
      // Not waited for: the form is done when the server has answered.
      void Promise.all(
        ["inbox", "notes", "links"].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
}
