"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { AiText } from "@/components/ui/AiText";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { PERSONA_OPTIONS, TOOL_LABELS, type PersonaId } from "@/lib/chat";
import { ApiError } from "@/lib/query";
import { cn } from "@/lib/utils";
import { ActionChips } from "./ActionChips";
import { Composer } from "./Composer";
import type { Drafts } from "./drafts";
import { UsedMemories } from "./UsedMemories";
import {
  oldestFirst,
  useChatStream,
  useMessages,
  useSessionMutations,
  type ChatMessage,
  type ChatSession,
} from "./use-chat";
import { useTypedReply } from "./use-typed-reply";
import { useVoiceChat } from "./use-voice-chat";

/** One chat: history (oldest first), the reply being written, and the composer. */
export function Conversation({
  session,
  drafts,
}: {
  session: ChatSession;
  /** Unsent messages by chat, so looking at another one doesn't lose them. */
  drafts: Drafts;
}) {
  const messages = useMessages(session.id);
  const onScreen = React.useRef(false);
  React.useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  const { live, send, retry, stop } = useChatStream(session.id, (text) => {
    drafts.restore(session.id, text);
    if (!onScreen.current) notify("Couldn't send your message. It's back in its chat.");
  });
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
  const reply = useTypedReply(live, list);
  const voice = useVoiceChat({
    chatId: session.id,
    drafts,
    reply,
    streaming: live.streaming,
    send,
  });

  React.useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [list.length, reply.shown, live.userText]);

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
      <header className="mb-3 border-b border-line pb-3">
        <h1 className="truncate text-heading font-semibold">{session.title}</h1>
        <p className="text-small text-ink-muted">Your assistant in PLOS</p>
      </header>
      <div
        className="min-h-0 flex-1 overflow-y-auto pr-1"
        aria-live="polite"
        aria-busy={live.streaming || reply.shown !== null}
      >
        <div className="mx-auto flex max-w-[760px] flex-col gap-4 pb-4">
          <QueryRegion
            query={messages}
            loadingLabel="Loading messages"
            isEmpty={(data) => data.pages.every((p) => p.items.length === 0) && !live.userText}
            empty={
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <BrandMark className="size-12" />
                <h2 className="text-page font-semibold tablet:text-hero">
                  What&apos;s on your mind?
                </h2>
                <p className="max-w-[48ch] text-body text-ink-muted">
                  Try “Plan my afternoon”, “How much did I spend on dining last month?” or “Add a
                  task to call the bank tomorrow”.
                </p>
              </div>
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
                    persona={session.persona}
                    typed={m.id === reply.id ? reply.shown : null}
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
            <AssistantFrame persona={session.persona}>
              {reply.shown ? <AiText text={reply.shown} /> : null}
              <p className="mt-1 flex items-center gap-2 text-small text-ink-muted">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                {live.tool ? (TOOL_LABELS[live.tool] ?? "Looking something up…") : "Writing…"}
              </p>
            </AssistantFrame>
          ) : null}
          {live.sendError ? <Notice tone="danger">{live.sendError.message}</Notice> : null}
          <div ref={bottom} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[760px] space-y-1">
        <Composer
          chatId={session.id}
          drafts={drafts}
          persona={session.persona}
          onPersonaChange={changePersona}
          onSend={(text) => void send(text)}
          onStop={() => {
            reply.finish();
            voice.hush();
            stop();
          }}
          streaming={live.streaming}
          voice={voice}
        />
        <p className="text-center text-small text-ink-muted">Double-check important details.</p>
      </div>
    </div>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex max-w-[85%] animate-rise flex-col items-end gap-1 self-end">
      <span aria-hidden="true" className="text-small text-ink-muted">
        You
      </span>
      <div className="whitespace-pre-wrap rounded-lg border border-accent-line bg-accent-soft px-4 py-2.5 text-body">
        {text}
      </div>
    </div>
  );
}

/** An assistant reply: the PLOS mark and persona, then the content. */
function AssistantFrame({ persona, children }: { persona: string; children: React.ReactNode }) {
  const label = PERSONA_OPTIONS.find((p) => p.id === persona)?.label ?? "PLOS";
  return (
    <div className="flex max-w-[80ch] animate-rise gap-3">
      <BrandMark className="size-8" />
      <div className="min-w-0 flex-1 space-y-2">
        <p aria-hidden="true" className="text-small">
          <span className="font-semibold text-accent">PLOS</span>
          <span className="text-ink-muted"> · {label}</span>
        </p>
        {children}
      </div>
    </div>
  );
}

function Message({
  message: m,
  sessionId,
  persona,
  typed,
  onRetry,
}: {
  message: ChatMessage;
  sessionId: string;
  persona: string;
  /** The part written so far, while this reply is still appearing. */
  typed: string | null;
  onRetry: (() => void) | undefined;
}) {
  if (m.role === "USER") return <UserBubble text={m.content} />;
  return (
    <AssistantFrame persona={persona}>
      <div className={cn(m.errorCode && "space-y-2")}>
        {m.content ? <AiText text={typed ?? m.content} /> : null}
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
        {typed === null ? <ActionChips chips={m.actions} sessionId={sessionId} /> : null}
        {typed === null ? <UsedMemories memories={m.memories ?? []} /> : null}
      </div>
    </AssistantFrame>
  );
}
