"use client";

import * as React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useSendChat, type ChatAction } from "@/hooks/useChat";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Sparkles, Bookmark, Loader2, Bot, User, AlertCircle, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: ChatAction[];
  error?: string;
}

const GREETING =
  "Hey — PLOS Builder here. Tell me what you want to add or change. I'll save anything that looks like a feature request to your backlog so you can pick it up later.";

export function ChatPanel() {
  const [turns, setTurns] = React.useState<ChatTurn[]>([
    { id: "intro", role: "assistant", content: GREETING },
  ]);
  const [draft, setDraft] = React.useState("");
  const sendMutation = useSendChat();
  const qc = useQueryClient();
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, sendMutation.isPending]);

  async function send() {
    const text = draft.trim();
    if (!text || sendMutation.isPending) return;

    const userTurn: ChatTurn = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setDraft("");

    // Build history for the API: skip the static intro, send everything else
    const apiMessages = nextTurns
      .filter((t) => t.id !== "intro")
      .map((t) => ({ role: t.role, content: t.content }));

    try {
      const result = await sendMutation.mutateAsync({
        messages: apiMessages,
        persona: "builder",
      });
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: result.reply,
          actions: result.actions,
        },
      ]);
      if (result.backlogSaved > 0) {
        toast.success(
          result.backlogSaved === 1
            ? "1 item saved to backlog"
            : `${result.backlogSaved} items saved to backlog`,
        );
        qc.invalidateQueries({ queryKey: ["backlog"] });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Chat failed";
      setTurns((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: msg,
          error: msg,
        },
      ]);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  function clearChat() {
    setTurns([{ id: "intro", role: "assistant", content: GREETING }]);
    setDraft("");
    textareaRef.current?.focus();
  }

  return (
    <div className="flex h-[calc(100vh-9rem)] flex-col gap-3">
      <Card
        ref={scrollerRef}
        className="flex-1 overflow-y-auto p-4 sm:p-6"
      >
        <div className="mx-auto max-w-3xl space-y-4">
          {turns.map((t) => (
            <ChatBubble key={t.id} turn={t} />
          ))}
          {sendMutation.isPending ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Builder is thinking…
            </div>
          ) : null}
        </div>
      </Card>

      <Card className="p-3 sm:p-4">
        <div className="mx-auto max-w-3xl space-y-2">
          <Textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={sendMutation.isPending}
            placeholder="Ask anything or describe a feature you want… (Enter to send, Shift+Enter for newline)"
            className="min-h-[60px] resize-y"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Builder persona</span>
              <span aria-hidden>·</span>
              <Link href="/backlog" className="underline-offset-2 hover:underline">
                View backlog
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearChat}
                disabled={sendMutation.isPending || turns.length <= 1}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" />
                Clear
              </Button>
              <Button
                type="button"
                onClick={send}
                disabled={sendMutation.isPending || !draft.trim()}
              >
                <Send className="mr-1 h-4 w-4" />
                Send
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

function ChatBubble({ turn }: { turn: ChatTurn }) {
  const isUser = turn.role === "user";
  return (
    <div className={cn("flex gap-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs",
          isUser
            ? "bg-primary text-primary-foreground"
            : turn.error
              ? "bg-destructive/10 text-destructive"
              : "bg-secondary text-secondary-foreground",
        )}
      >
        {isUser ? <User className="h-3.5 w-3.5" /> : turn.error ? <AlertCircle className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
      </div>
      <div className={cn("min-w-0 max-w-[85%] space-y-2", isUser && "items-end")}>
        <div
          className={cn(
            "rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words",
            isUser
              ? "bg-primary text-primary-foreground rounded-tr-sm"
              : turn.error
                ? "bg-destructive/10 text-destructive rounded-tl-sm border border-destructive/20"
                : "bg-muted rounded-tl-sm",
          )}
        >
          {turn.content}
        </div>
        {turn.actions && turn.actions.length > 0 ? (
          <div className={cn("space-y-1.5", isUser && "flex flex-col items-end")}>
            {turn.actions.map((a, i) => (
              <Link
                key={i}
                href="/backlog"
                className="inline-flex items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <Bookmark className="h-3 w-3" />
                <span className="font-medium text-foreground">Saved to backlog:</span>
                <span className="max-w-[260px] truncate">{a.title}</span>
                {a.area ? <Badge variant="outline" className="ml-1 text-[10px]">{a.area}</Badge> : null}
                {a.priority ? <Badge variant="outline" className="text-[10px]">{a.priority}</Badge> : null}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
