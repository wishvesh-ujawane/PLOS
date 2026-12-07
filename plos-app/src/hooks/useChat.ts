"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";

export type ChatRole = "USER" | "ASSISTANT" | "SYSTEM";

// Kept in lockstep with the server-side `SavedAs` union in src/lib/ai/actions.ts.
// (That module imports Prisma so we can't re-export from it into a "use client" hook.)
export type SavedAs =
  | { kind: "backlog"; id: string; title: string }
  | { kind: "task"; id: string; title: string }
  | { kind: "goal"; id: string; title: string }
  | { kind: "idea"; id: string; title: string }
  | { kind: "journal"; id: string; date: string }
  | { kind: "memory"; id: string; content: string }
  | { kind: "project"; id: string; title: string }
  | { kind: "habit"; id: string; title: string }
  | { kind: "habit_log"; id: string; title: string; date: string; completed: boolean }
  | { kind: "task_today"; id: string; title: string }
  | { kind: "task_done"; id: string; title: string }
  | {
      kind: "expense";
      id: string;
      amount: string;
      currency: string;
      account: string;
      category: string | null;
    }
  | {
      kind: "income";
      id: string;
      amount: string;
      currency: string;
      account: string;
      category: string | null;
    }
  | { kind: "budget"; id: string; amount: string; category: string; month: string }
  | { kind: "error"; error: string };

export interface ChatMessageRow {
  id: string;
  role: ChatRole;
  content: string;
  provider: string | null;
  model: string | null;
  errorCode: string | null;
  actionsJson: SavedAs[] | null;
  createdAt: string;
}

export interface ChatSession {
  id: string;
  title: string;
  persona: string;
  pinned: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count: { messages: number };
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessageRow[];
}

// ─── Sessions ────────────────────────────────────────────────────────────────

export function useChatSessions(includeArchived = false) {
  return useQuery({
    queryKey: ["chat-sessions", { includeArchived }],
    queryFn: () =>
      api<{ sessions: ChatSession[] }>(
        `/api/ai/sessions${includeArchived ? "?archived=true" : ""}`,
      ).then((r) => r.sessions),
  });
}

export function useChatSession(id: string | null) {
  return useQuery({
    queryKey: ["chat-session", id],
    enabled: Boolean(id),
    queryFn: () =>
      api<{ session: ChatSessionDetail }>(`/api/ai/sessions/${id}`).then((r) => r.session),
    // Poll every 2s while the conversation is in a pending state — the last
    // persisted message is a USER row with no following ASSISTANT, meaning
    // the server is still mid-stream / mid-extraction (possibly from a
    // previous visit if the user navigated away mid-turn). The poll stops
    // as soon as an ASSISTANT row lands. Capped via staleTime to avoid
    // hammering when we're not pending.
    refetchInterval: (query) => {
      const data = query.state.data as ChatSessionDetail | undefined;
      const msgs = data?.messages;
      if (!msgs?.length) return false;
      const last = msgs[msgs.length - 1];
      if (last.role === "USER") return 2000;
      // Assistant row landed but actionsJson may still be null (extraction
      // running in background). Poll a few more times to catch chips.
      if (
        last.role === "ASSISTANT" &&
        last.actionsJson == null &&
        Date.now() - new Date(last.createdAt).getTime() < 20_000
      ) {
        return 2500;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useUpdateChatSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...patch
    }: {
      id: string;
      title?: string;
      pinned?: boolean;
      archived?: boolean;
    }) =>
      api<{ session: ChatSession }>(`/api/ai/sessions/${id}`, {
        method: "PATCH",
        body: patch,
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["chat-sessions"] });
      qc.invalidateQueries({ queryKey: ["chat-session", vars.id] });
    },
  });
}

export function useDeleteChatSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/ai/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat-sessions"] }),
  });
}

// ─── Streaming send ──────────────────────────────────────────────────────────

export interface ChatStreamEvents {
  onSession?: (sessionId: string) => void;
  onToken?: (delta: string) => void;
  /**
   * Fires when the model stops yielding tokens AND the assistant ChatMessage
   * row has been persisted. `actions` is always `[]` here — intent extraction
   * runs after this event and emits `onDoneActions` separately. Treat this
   * as the signal to flip the bubble out of `streaming: true`.
   */
  onDone?: (info: {
    sessionId: string;
    messageId: string;
    actions: SavedAs[];
    provider: string;
    model: string;
  }) => void;
  /**
   * Fires after intent extraction completes (15s hard timeout server-side).
   * `actions` contains the chips to render. Patch the assistant bubble whose
   * `messageId` matches.
   */
  onDoneActions?: (info: { messageId: string; actions: SavedAs[] }) => void;
  onError?: (info: { status: number; message: string }) => void;
}

// Keep this union in sync with PersonaId in src/lib/ai/personas.ts (ADL #23).
export type PersonaIdClient = "builder" | "coach" | "mentor" | "tactician";

export interface SendOptions {
  sessionId?: string;
  content: string;
  persona?: PersonaIdClient;
  signal?: AbortSignal;
  events?: ChatStreamEvents;
}

/**
 * Calls /api/ai/chat as an SSE stream, parses events, and invokes callbacks.
 * Returns a promise that resolves when the stream ends.
 */
export async function sendChatStream(opts: SendOptions): Promise<void> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: opts.sessionId,
      content: opts.content,
      persona: opts.persona ?? "builder",
    } satisfies { sessionId?: string; content: string; persona: PersonaIdClient }),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let message = text || res.statusText || "Chat request failed";
    try {
      const j = JSON.parse(text);
      if (j?.error) message = j.error;
    } catch {
      /* ignore */
    }
    opts.events?.onError?.({ status: res.status, message });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      // Aborted or network blip — exit silently; caller decides what to do.
      return;
    }
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });

    // SSE frames are separated by a blank line.
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
      if (!dataLine) continue;
      const payload = dataLine.slice(6).trim();
      if (payload === "[DONE]") return;
      try {
        const evt = JSON.parse(payload);
        switch (evt.type) {
          case "session":
            opts.events?.onSession?.(evt.sessionId);
            break;
          case "token":
            opts.events?.onToken?.(evt.delta);
            break;
          case "done":
            opts.events?.onDone?.({
              sessionId: evt.sessionId,
              messageId: evt.messageId,
              actions: evt.actions ?? [],
              provider: evt.provider ?? "",
              model: evt.model ?? "",
            });
            break;
          case "done-actions":
            opts.events?.onDoneActions?.({
              messageId: evt.messageId,
              actions: evt.actions ?? [],
            });
            break;
          case "error":
            opts.events?.onError?.({
              status: evt.status ?? 500,
              message: evt.message ?? "Stream error",
            });
            break;
        }
      } catch {
        // ignore malformed frame
      }
    }
  }
}
