import type { PersonaId } from "@/lib/chat";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { z } from "zod";
import { ApiError } from "~/lib/api/client";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi } from "~/lib/sync/provider";
import {
  IDLE,
  messageListSchema,
  onStreamEvent,
  sessionListSchema,
  sessionSchema,
  type LiveReply,
} from "./schemas";

export const CHAT_KEY = ["chat"] as const;
const SESSIONS_KEY = [...CHAT_KEY, "sessions"] as const;
const messagesKey = (id: string) => [...CHAT_KEY, "messages", id] as const;

/** Chat is online-only (PRD FR-MOB-06); saved history and sessions still show offline. */
export function useSessions() {
  const api = useApi();
  return useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: async ({ signal }) =>
      (await api.request("/api/chat/sessions", { schema: sessionListSchema, signal })).data,
  });
}

export function useMessages(sessionId: string | null) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: messagesKey(sessionId ?? "none"),
    enabled: sessionId !== null,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const qs = new URLSearchParams({ limit: "30" });
      if (pageParam) qs.set("cursor", pageParam);
      const { data, meta } = await api.request(`/api/chat/sessions/${sessionId}/messages?${qs}`, {
        schema: messageListSchema,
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

export function useSessionChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: SESSIONS_KEY });
  return {
    create: useMutation({
      mutationFn: (persona: PersonaId) =>
        create("/api/chat/sessions", { persona }, sessionSchema).then((r) => r.data),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        input,
      }: {
        id: string;
        input: { title?: string; pinned?: boolean; archived?: boolean };
      }) =>
        api.request(`/api/chat/sessions/${id}`, {
          method: "PATCH",
          body: input,
          schema: z.unknown(),
        }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        api.request(`/api/chat/sessions/${id}`, { method: "DELETE", schema: z.unknown() }),
      onSuccess: refresh,
    }),
    undo: useMutation({
      mutationFn: (actionId: string) =>
        api.request(`/api/ai-actions/${actionId}/undo`, { method: "POST", schema: z.unknown() }),
      onSettled: () => client.invalidateQueries({ queryKey: CHAT_KEY }),
    }),
  };
}

/**
 * Sends a message and follows the streamed reply (API §7.15). A reply that
 * fails is retried with `retry`, never by sending the message again.
 */
export function useLiveReply(sessionId: string | null) {
  const api = useApi();
  const client = useQueryClient();
  const [live, setLive] = useState<LiveReply>(IDLE);
  const abort = useRef<AbortController | null>(null);

  const run = useCallback(
    async (path: string, body: unknown, userText: string | null): Promise<boolean> => {
      if (!sessionId) return false;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setLive({ ...IDLE, userText, streaming: true });
      // The server's first event says the message is saved (API §7.15).
      let saved = false;
      try {
        await api.stream(path, { body, signal: controller.signal }, (event) => {
          if (event.event === "message") saved = true;
          setLive((cur) => onStreamEvent(cur, event));
        });
        setLive((cur) =>
          cur.streaming ? { ...cur, streaming: false, finish: cur.finish ?? "stop" } : cur,
        );
      } catch (err) {
        // A message that wasn't saved leaves the conversation: its text goes back to the composer.
        const text = saved ? userText : null;
        if (controller.signal.aborted) {
          setLive((cur) => ({ ...cur, userText: text, streaming: false, finish: "stopped" }));
          return saved;
        }
        const error =
          err instanceof ApiError
            ? { code: err.code, message: err.message }
            : { code: "NETWORK", message: "The reply was cut off. Try again." };
        setLive((cur) => ({ ...cur, userText: text, streaming: false, error }));
      } finally {
        // Not awaited: offline this waits for a connection, and the composer needs the outcome now.
        void client.invalidateQueries({ queryKey: messagesKey(sessionId) });
        void client.invalidateQueries({ queryKey: SESSIONS_KEY });
        void client.invalidateQueries({ queryKey: ["approvals"] });
      }
      return saved;
    },
    [api, client, sessionId],
  );

  return {
    live,
    /** Resolves to whether the server saved the message. */
    send: (content: string) =>
      run(`/api/chat/sessions/${sessionId}/messages`, { content }, content),
    retry: (assistantMessageId: string) =>
      run(`/api/chat/messages/${assistantMessageId}/retry`, {}, null),
    stop: () => abort.current?.abort(),
    clear: () => setLive(IDLE),
  };
}
