"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { AiText } from "@/components/ui/AiText";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { TOOL_LABELS, type PersonaId } from "@/lib/chat";
import { ApiError } from "@/lib/query";
import { cn } from "@/lib/utils";
import { ActionChips } from "./ActionChips";
import { Composer } from "./Composer";
import {
  oldestFirst,
  useChatStream,
  useMessages,
  useSessionMutations,
  type ChatMessage,
  type ChatSession,
} from "./use-chat";

/** One chat: history (oldest first), the reply being written, and the composer. */
export function Conversation({ session }: { session: ChatSession }) {
  const messages = useMessages(session.id);
  const { live, send, retry, stop } = useChatStream(session.id);
  const { update } = useSessionMutations();
  const bottom = React.useRef<HTMLDivElement>(null);
  const list = oldestFirst(messages.data);
  const shown = new Set(list.map((m) => m.id));
  const liveUser =
    live.streaming && live.userText && !(live.userMessageId && shown.has(live.userMessageId));
  const liveReply =
    live.streaming && !(live.assistantMessageId && shown.has(live.assistantMessageId));
  const last = list.at(-1);
  const lastFailed = last?.role === "ASSISTANT" && last.errorCode ? last : undefined;

  React.useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [list.length, live.text, live.userText]);

  const changePersona = (persona: PersonaId) =>
    update.mutate(
      { id: session.id, input: { persona } },
      {
        onError: (err) =>
          notify(err instanceof ApiError ? err.message : "Couldn't change the persona."),
      },
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h1 className="mb-2 truncate text-subheading font-semibold">{session.title}</h1>
      <div
        className="min-h-0 flex-1 overflow-y-auto pr-1"
        aria-live="polite"
        aria-busy={live.streaming}
      >
        <div className="mx-auto flex max-w-[760px] flex-col gap-4 pb-4">
          <QueryRegion
            query={messages}
            loadingLabel="Loading messages"
            isEmpty={(data) => data.pages.every((p) => p.items.length === 0) && !live.userText}
            empty={
              <EmptyState
                title="What's on your mind?"
                description="Try “Plan my afternoon”, “How much did I spend on dining last month?” or “Add a task to call the bank tomorrow”."
              />
            }
          >
            {() => (
              <>
                {messages.hasNextPage ? (
                  <Button
                    variant="ghost"
                    className="self-center"
                    loading={messages.isFetchingNextPage}
                    onClick={() => void messages.fetchNextPage()}
                  >
                    Load earlier messages
                  </Button>
                ) : null}
                {list.map((m) => (
                  <Message
                    key={m.id}
                    message={m}
                    sessionId={session.id}
                    onRetry={
                      m.id === lastFailed?.id && !live.streaming
                        ? () => void retry(m.id)
                        : undefined
                    }
                  />
                ))}
              </>
            )}
          </QueryRegion>
          {liveUser && live.userText ? <UserBubble text={live.userText} /> : null}
          {liveReply ? (
            <div className="max-w-[72ch]">
              {live.text ? <AiText text={live.text} /> : null}
              <p className="mt-1 flex items-center gap-2 text-small text-ink-muted">
                <Loader2
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
                {live.tool ? (TOOL_LABELS[live.tool] ?? "Looking something up…") : "Writing…"}
              </p>
            </div>
          ) : null}
          {live.sendError ? <Notice tone="danger">{live.sendError.message}</Notice> : null}
          <div ref={bottom} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[760px]">
        <Composer
          persona={session.persona}
          onPersonaChange={changePersona}
          onSend={(text) => void send(text)}
          onStop={stop}
          streaming={live.streaming}
          restoreText={live.sendError?.text ?? null}
        />
      </div>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="max-w-[85%] self-end whitespace-pre-wrap rounded-md bg-accent-soft px-3 py-2 text-body">
      {text}
    </div>
  );
}

function Message({
  message: m,
  sessionId,
  onRetry,
}: {
  message: ChatMessage;
  sessionId: string;
  onRetry: (() => void) | undefined;
}) {
  if (m.role === "USER") return <UserBubble text={m.content} />;
  return (
    <div className={cn("max-w-[72ch]", m.errorCode && "space-y-2")}>
      {m.content ? <AiText text={m.content} /> : null}
      {m.errorCode ? (
        <Notice
          tone="attention"
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {m.errorCode.startsWith("AI_")
            ? "AI is paused. Your message is saved."
            : "This reply didn't finish."}
        </Notice>
      ) : null}
      <ActionChips chips={m.actions} sessionId={sessionId} />
    </div>
  );
}
