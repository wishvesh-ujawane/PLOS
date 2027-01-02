"use client";

import * as React from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { isPersonaId, type PersonaId } from "@/lib/chat";
import {
  ApiError,
  apiFetch,
  apiFetchList,
  apiStream,
  newIdempotencyKey,
  refreshAfter,
} from "@/lib/query";

export interface ChatSession {
  id: string;
  title: string;
  persona: PersonaId;
  /** From the API: the real persona when `persona` carries an older name for released apps. */
  personaId?: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActionChip {
  id: string;
  type: string;
  tier: number;
  status: "APPLIED" | "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED" | "UNDONE" | "FAILED";
  title: string;
  link: string;
  undoUntil: string | null;
}

export interface ChatMessage {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  errorCode: string | null;
  createdAt: string;
  actions: ActionChip[];
  /** The memories the reply was given (FR-MEM-04). */
  memories?: Array<{ id: string; content: string }>;
}

type MessagePage = { items: ChatMessage[]; nextCursor: string | null };

export const CHAT_KEY = ["chat"] as const;
const SESSIONS_KEY = [...CHAT_KEY, "sessions"] as const;

const withRealPersona = (s: ChatSession): ChatSession => ({
  ...s,
  persona: s.personaId && isPersonaId(s.personaId) ? s.personaId : s.persona,
});
const fetchSessions = (url: string) =>
  apiFetch<ChatSession[]>(url).then((list) => list.map(withRealPersona));
const messagesKey = (sessionId: string) => [...CHAT_KEY, "messages", sessionId] as const;

export function useSessions() {
  return useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: () => fetchSessions("/api/chat/sessions"),
  });
}

/** Archived chats (F2), loaded only while their list is open. */
export function useArchivedSessions(enabled: boolean) {
  return useQuery({
    queryKey: [...SESSIONS_KEY, "archived"],
    queryFn: () => fetchSessions("/api/chat/sessions?archived=true"),
    enabled,
  });
}

export function useSessionMutations() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: SESSIONS_KEY });
  return {
    create: useMutation({
      mutationFn: (input: { persona?: PersonaId }) =>
        apiFetch<ChatSession>("/api/chat/sessions", {
          method: "POST",
          body: input,
          // A new chat per press: nothing is typed, and there's no form to retry from.
          idempotencyKey: newIdempotencyKey(),
        }).then(withRealPersona),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        input,
      }: {
        id: string;
        input: Partial<Pick<ChatSession, "title" | "persona" | "pinned" | "archived">>;
      }) =>
        apiFetch<ChatSession>(`/api/chat/sessions/${id}`, { method: "PATCH", body: input }).then(
          withRealPersona,
        ),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiFetch<null>(`/api/chat/sessions/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}

/** History newest first; the conversation shows it oldest first. */
export function useMessages(sessionId: string | null) {
  return useInfiniteQuery({
    queryKey: messagesKey(sessionId ?? "none"),
    enabled: sessionId !== null,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<MessagePage> => {
      const qs = new URLSearchParams({ limit: "30" });
      if (pageParam) qs.set("cursor", pageParam);
      const { data, meta } = await apiFetchList<ChatMessage[]>(
        `/api/chat/sessions/${sessionId}/messages?${qs}`,
      );
      return {
        items: data,
        nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function oldestFirst(data: InfiniteData<MessagePage> | undefined): ChatMessage[] {
  return (data?.pages ?? []).flatMap((p) => p.items).reverse();
}

export interface LiveReply {
  userText: string | null;
  /** Ids from the first stream event; the live bubbles hide once the history has them. */
  userMessageId: string | null;
  assistantMessageId: string | null;
  text: string;
  tool: string | null;
  streaming: boolean;
  /** The request failed before the reply started (nothing saved): `onUnsent` gets the text back. */
  sendError: { code: string; message: string } | null;
}

const IDLE: LiveReply = {
  userText: null,
  userMessageId: null,
  assistantMessageId: null,
  text: "",
  tool: null,
  streaming: false,
  sendError: null,
};

/**
 * Sends a message (or retries a failed reply) and follows the streamed reply
 * (API §7.15 events). When it ends, the history is reloaded, so saved text,
 * chips and guardrail replacements come from the server.
 */
export function useChatStream(sessionId: string | null, onUnsent: (text: string) => void) {
  const client = useQueryClient();
  // Read when a send fails, which can be after this chat was closed.
  const unsent = React.useRef(onUnsent);
  React.useEffect(() => {
    unsent.current = onUnsent;
  });
  const [live, setLive] = React.useState<LiveReply>(IDLE);
  const controller = React.useRef<AbortController | null>(null);

  const run = React.useCallback(
    async (url: string, body: unknown, userText: string | null) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      setLive({ ...IDLE, userText, streaming: true });
      try {
        await apiStream(url, { body, signal: abort.signal }, ({ event, data }) => {
          const d = (data ?? {}) as Record<string, unknown>;
          setLive((cur) => {
            switch (event) {
              case "message":
                return {
                  ...cur,
                  userMessageId: typeof d.userMessageId === "string" ? d.userMessageId : null,
                  assistantMessageId:
                    typeof d.assistantMessageId === "string" ? d.assistantMessageId : null,
                };
              case "token":
                return { ...cur, text: cur.text + String(d.text ?? ""), tool: null };
              case "tool":
                return { ...cur, tool: String(d.name ?? "") };
              // An `error` event means the failed reply was saved; the history shows it with Retry.
              default:
                return cur;
            }
          });
        });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          if (userText !== null) unsent.current(userText);
          setLive((cur) => ({
            ...cur,
            sendError: {
              code: err instanceof ApiError ? err.code : "INTERNAL",
              message: err instanceof ApiError ? err.message : "Couldn't send. Try again.",
            },
          }));
        }
      } finally {
        controller.current = null;
        if (sessionId) await client.invalidateQueries({ queryKey: messagesKey(sessionId) });
        await client.invalidateQueries({ queryKey: SESSIONS_KEY });
        // The reply may have added something (a task, an idea) or left a proposal waiting.
        await refreshAfter(client, "approvals");
        setLive((cur) => (cur.sendError ? { ...IDLE, sendError: cur.sendError } : IDLE));
      }
    },
    [client, sessionId],
  );

  return {
    live,
    send: (content: string) =>
      run(`/api/chat/sessions/${sessionId}/messages`, { content }, content),
    retry: (messageId: string) => run(`/api/chat/messages/${messageId}/retry`, {}, null),
    stop: () => controller.current?.abort(),
    clearSendError: () => setLive(IDLE),
  };
}

/** Undo a tier-1 action from its chip (API §7.16). */
export function useUndoAction(sessionId: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (actionId: string) =>
      apiFetch(`/api/ai-actions/${actionId}/undo`, { method: "POST" }),
    onSuccess: async () => {
      if (sessionId) await client.invalidateQueries({ queryKey: messagesKey(sessionId) });
      await refreshAfter(client, "approvals");
    },
  });
}
