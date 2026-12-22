"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Radar } from "@/components/ui/radar";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { DEFAULT_PERSONA } from "@/lib/chat";
import { ApiError } from "@/lib/query";
import { Conversation } from "./Conversation";
import { ArchivedChats } from "./ArchivedChats";
import { SessionList } from "./SessionList";
import { useSessionMutations, useSessions } from "./use-chat";

/**
 * Chat (PRD §7.15, DESIGN §8.21, §14.12): sessions beside the conversation on
 * desktop; on smaller screens the sessions open in a sheet. The open chat is in
 * the URL (`/chat?s=<id>`), so a reload keeps it.
 */
export function ChatPage() {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("s");
  const sessions = useSessions();
  const { create } = useSessionMutations();
  const [listOpen, setListOpen] = React.useState(false);
  const current = sessions.data?.find((s) => s.id === sessionId) ?? null;

  const open = (id: string | null) => {
    setListOpen(false);
    router.replace(id ? `/chat?s=${id}` : "/chat");
  };

  const newChat = async () => {
    try {
      const session = await create.mutateAsync({ persona: current?.persona ?? DEFAULT_PERSONA });
      open(session.id);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Couldn't start a chat. Try again.");
    }
  };

  const list = (
    <div className="space-y-2">
      <SessionList
        sessions={sessions}
        selectedId={sessionId}
        onSelect={open}
        onDeleted={(id) => id === sessionId && open(null)}
      />
      <ArchivedChats onRestored={open} />
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[28rem] gap-5 tablet:h-[calc(100dvh-9rem)]">
      <aside
        className="hidden w-72 shrink-0 animate-rise flex-col gap-3 border-r border-line pr-5 desktop:flex"
        aria-label="Chats"
      >
        <h2 className="text-heading font-semibold">Conversations</h2>
        <Button onClick={() => void newChat()} loading={create.isPending}>
          <Plus aria-hidden="true" />
          New chat
        </Button>
        <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="Conversation">
        {/* An open conversation's title is the page heading; without one, the page still needs one. */}
        {current ? null : <h1 className="sr-only">Chat</h1>}
        <div className="mb-3 flex items-center gap-2 desktop:hidden">
          <Button variant="secondary" onClick={() => setListOpen(true)}>
            <MessagesSquare aria-hidden="true" />
            Chats
          </Button>
          <Button variant="ghost" onClick={() => void newChat()} loading={create.isPending}>
            <Plus aria-hidden="true" />
            New chat
          </Button>
        </div>
        {current ? (
          <Conversation key={current.id} session={current} />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            {sessionId && sessions.isSuccess ? (
              <EmptyState
                title="This chat doesn't exist."
                description="Plan your day, think something through, or ask about your own data."
                action={
                  <Button onClick={() => void newChat()} loading={create.isPending}>
                    New chat
                  </Button>
                }
              />
            ) : (
              <Card variant="hero" className="relative w-full max-w-[880px] overflow-hidden">
                <Radar className="-right-16 top-1/2 hidden size-[340px] -translate-y-1/2 tablet:block" />
                <div className="relative space-y-4 p-6 tablet:p-10 tablet:pr-[300px]">
                  <BrandMark className="size-10" />
                  <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
                    Personal Life OS
                  </p>
                  <h2 className="text-page font-semibold tablet:text-hero">Ask PLOS anything.</h2>
                  <p className="max-w-[44ch] text-body text-ink-muted">
                    Plan your day, think something through, or ask about your own data.
                  </p>
                  <Button onClick={() => void newChat()} loading={create.isPending}>
                    <Plus aria-hidden="true" />
                    New chat
                  </Button>
                </div>
              </Card>
            )}
          </div>
        )}
      </section>

      <Sheet open={listOpen} onOpenChange={setListOpen} title="Chats">
        {list}
      </Sheet>
    </div>
  );
}
