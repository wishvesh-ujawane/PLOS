"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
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
      const session = await create.mutateAsync({ persona: current?.persona ?? "coach" });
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
    <div className="flex h-[calc(100dvh-8rem)] min-h-[28rem] gap-5 tablet:h-[calc(100dvh-6rem)]">
      <aside className="hidden w-72 shrink-0 flex-col gap-3 desktop:flex" aria-label="Chats">
        <Button onClick={() => void newChat()} loading={create.isPending}>
          <Plus aria-hidden="true" />
          New chat
        </Button>
        <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="Conversation">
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
            <EmptyState
              title={
                sessionId && sessions.isSuccess ? "This chat doesn't exist." : "Ask PLOS anything."
              }
              description="Plan your day, think something through, or ask about your own data."
              action={
                <Button onClick={() => void newChat()} loading={create.isPending}>
                  New chat
                </Button>
              }
            />
          </div>
        )}
      </section>

      <Sheet open={listOpen} onOpenChange={setListOpen} title="Chats">
        {list}
      </Sheet>
    </div>
  );
}
