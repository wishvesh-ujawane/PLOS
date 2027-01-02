"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { SplitPanes } from "@/components/layout/SplitView";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Radar } from "@/components/ui/radar";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { DEFAULT_PERSONA } from "@/lib/chat";
import { ApiError } from "@/lib/query";
import { Conversation } from "./Conversation";
import { ArchivedChats } from "./ArchivedChats";
import { chatDrafts } from "./drafts";
import { SessionList } from "./SessionList";
import { useArchivedSessions, useSessionMutations, useSessions } from "./use-chat";

/**
 * Chat (PRD §7.15, DESIGN §8.21, §14.12): sessions beside the conversation from
 * 700 px (§8.30); on a phone the sessions open in a sheet. The open chat is in the
 * URL (`/chat?s=<id>`), so a reload keeps it, and an unsent message stays with its chat.
 */
export function ChatPage() {
  const router = useRouter();
  const params = useSearchParams();
  const sessionId = params.get("s");
  const sessions = useSessions();
  const { create, update } = useSessionMutations();
  const [listOpen, setListOpen] = React.useState(false);
  const active = sessions.data?.find((s) => s.id === sessionId) ?? null;
  // A search result can point to an archived chat, which the list leaves out.
  const notListed = sessionId !== null && sessions.isSuccess && !active;
  const archived = useArchivedSessions(notListed);
  const current = active ?? archived.data?.find((s) => s.id === sessionId) ?? null;

  const restore = (id: string) =>
    update.mutate(
      { id, input: { archived: false } },
      {
        onSuccess: () => notify("Chat restored"),
        onError: (err) =>
          notify(err instanceof ApiError ? err.message : "Couldn't restore it. Try again."),
      },
    );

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
    <>
      <SplitPanes
        narrow="detail"
        width="narrow"
        listLabel="Chats"
        list={
          <div className="flex flex-col gap-3">
            <h2 className="text-heading font-semibold">Conversations</h2>
            <Button onClick={() => void newChat()} loading={create.isPending}>
              <Plus aria-hidden="true" />
              New chat
            </Button>
            {list}
          </div>
        }
        detailProps={{
          "aria-label": "Conversation",
          className:
            "max-tablet:flex max-tablet:h-[calc(100dvh-10rem)] max-tablet:min-h-[28rem] max-tablet:flex-col tablet:px-4 tablet:pb-4 tablet:pt-5 desktop:px-8",
        }}
      >
        {/* An open conversation's title is the page heading; without one, the page still needs one. */}
        {current ? null : <h1 className="sr-only">Chat</h1>}
        <div className="mb-3 flex items-center gap-2 tablet:hidden">
          <Button variant="secondary" onClick={() => setListOpen(true)}>
            <MessagesSquare aria-hidden="true" />
            Chats
          </Button>
          <Button variant="ghost" onClick={() => void newChat()} loading={create.isPending}>
            <Plus aria-hidden="true" />
            New chat
          </Button>
        </div>
        {current?.archived ? (
          <Notice
            className="mb-3"
            action={
              <Button
                variant="secondary"
                size="sm"
                loading={update.isPending}
                onClick={() => restore(current.id)}
              >
                Restore
              </Button>
            }
          >
            This chat is archived.
          </Notice>
        ) : null}
        {current ? (
          <Conversation key={current.id} session={current} drafts={chatDrafts} />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            {notListed && archived.isSuccess ? (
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
                <Radar className="-right-16 top-1/2 hidden size-[340px] -translate-y-1/2 wide:block" />
                <div className="relative space-y-4 p-6 desktop:p-10 wide:pr-[300px]">
                  <BrandMark className="size-10" />
                  <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
                    Personal Life OS
                  </p>
                  <h2 className="text-page font-semibold desktop:text-hero">Ask PLOS anything.</h2>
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
      </SplitPanes>

      <Sheet open={listOpen} onOpenChange={setListOpen} title="Chats">
        {list}
      </Sheet>
    </>
  );
}
