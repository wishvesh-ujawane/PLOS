import type {
  ActionChip,
  ChatMessage,
  ChatSession as WebChatSession,
} from "@/features/chat/use-chat";
import { PERSONA_OPTIONS } from "@/lib/chat";
import { z } from "zod";
import type { SseEvent } from "~/lib/api/sse";

/** Chat (API §7.15), checked on arrival and typed against the web's DTOs. */
const chipSchema: z.ZodType<ActionChip> = z.object({
  id: z.string(),
  type: z.string(),
  tier: z.number(),
  status: z.enum(["APPLIED", "PENDING", "APPROVED", "REJECTED", "EXPIRED", "UNDONE", "FAILED"]),
  title: z.string(),
  link: z.string(),
  undoUntil: z.string().nullable(),
});
/**
 * `personaId` is the persona in use; `persona` names an older one for apps that
 * don't know it. Both are plain text here, so a persona added later never makes
 * the whole list unreadable.
 */
export type ChatSession = Omit<WebChatSession, "persona" | "personaId"> & {
  persona: string;
  personaId?: string | undefined;
};
export const sessionListSchema: z.ZodType<ChatSession[]> = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    persona: z.string(),
    personaId: z.string().optional(),
    pinned: z.boolean(),
    archived: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
);
export const sessionSchema = z.object({ id: z.string() }).passthrough();
export const messageListSchema: z.ZodType<ChatMessage[]> = z.array(
  z.object({
    id: z.string(),
    role: z.enum(["USER", "ASSISTANT"]),
    content: z.string(),
    errorCode: z.string().nullable(),
    createdAt: z.string(),
    actions: z.array(chipSchema),
  }),
);
export type { ActionChip, ChatMessage };

/** The name of the persona a chat uses; a neutral one for a persona newer than this app. */
export function personaLabel(session: Pick<ChatSession, "persona" | "personaId">): string {
  const id = session.personaId ?? session.persona;
  return PERSONA_OPTIONS.find((p) => p.id === id)?.label ?? "Assistant";
}

/** The reply being streamed, built from its events (API §7.15). */
export interface LiveReply {
  userText: string | null;
  userMessageId: string | null;
  assistantMessageId: string | null;
  text: string;
  tool: string | null;
  actions: ActionChip[];
  streaming: boolean;
  /** "guardrail": the saved reply was replaced by safe wording; the history shows it. */
  finish: "stop" | "stopped" | "guardrail" | null;
  error: { code: string; message: string } | null;
}

export const IDLE: LiveReply = {
  userText: null,
  userMessageId: null,
  assistantMessageId: null,
  text: "",
  tool: null,
  actions: [],
  streaming: false,
  finish: null,
  error: null,
};

const ids = z.object({ userMessageId: z.string(), assistantMessageId: z.string() });
const token = z.object({ text: z.string() });
const tool = z.object({ name: z.string() });
const actions = z.object({ actions: z.array(chipSchema) });
const done = z.object({ finishReason: z.enum(["stop", "stopped", "guardrail"]) });
const failure = z.object({ code: z.string(), message: z.string() });

/** One stream event applied to the live reply. Unknown or unreadable events change nothing. Pure. */
export function onStreamEvent(live: LiveReply, e: SseEvent): LiveReply {
  switch (e.event) {
    case "message": {
      const p = ids.safeParse(e.data);
      return p.success ? { ...live, ...p.data } : live;
    }
    case "token": {
      const p = token.safeParse(e.data);
      return p.success ? { ...live, text: live.text + p.data.text, tool: null } : live;
    }
    case "tool": {
      const p = tool.safeParse(e.data);
      return p.success ? { ...live, tool: p.data.name } : live;
    }
    case "actions": {
      const p = actions.safeParse(e.data);
      return p.success ? { ...live, actions: p.data.actions } : live;
    }
    case "done": {
      const p = done.safeParse(e.data);
      return {
        ...live,
        streaming: false,
        tool: null,
        finish: p.success ? p.data.finishReason : "stop",
      };
    }
    case "error": {
      const p = failure.safeParse(e.data);
      return {
        ...live,
        streaming: false,
        tool: null,
        error: p.success
          ? p.data
          : { code: "INTERNAL", message: "The reply couldn't be finished. Try again." },
      };
    }
    default:
      return live;
  }
}
