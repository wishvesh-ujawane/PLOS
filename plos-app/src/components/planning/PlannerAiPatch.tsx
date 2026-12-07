"use client";

import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { usePlannerPatch } from "@/hooks/usePlanningDay";
import { cn } from "@/lib/utils";

interface Props {
  date: string;
  className?: string;
}

const SUGGESTIONS = [
  "Block 30 min at 6:30pm to call mom",
  "Move my workout to 7am tomorrow",
  'Make "ship report" my top priority today',
  "Add 1 hour of reading after dinner",
];

export function PlannerAiPatch({ date, className }: Props) {
  const [message, setMessage] = useState("");
  const [lastReply, setLastReply] = useState<string | null>(null);
  const [lastRejections, setLastRejections] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const patch = usePlannerPatch();

  useEffect(() => {
    // Clear previous reply when the date changes.
    setLastReply(null);
    setLastRejections([]);
  }, [date]);

  async function submit(text: string) {
    const value = text.trim();
    if (!value) return;
    try {
      const res = await patch.mutateAsync({ date, message: value });
      setLastReply(res.reply);
      setLastRejections(res.rejections ?? []);
      setMessage("");
      const appliedCount =
        res.applied.created.length +
        res.applied.moved.length +
        (res.applied.prioritiesUpdated ? 1 : 0);
      if (appliedCount === 0) {
        toast.message("AI replied but didn't change your day.");
      } else {
        toast.success(`AI applied ${appliedCount} change${appliedCount === 1 ? "" : "s"}.`);
      }
    } catch (err) {
      const msg = (err as Error).message;
      setLastReply(null);
      setLastRejections([]);
      toast.error(msg, { duration: 6000 });
    }
  }

  return (
    <Card className={cn("space-y-2 p-3", className)}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Bot className="h-3.5 w-3.5" />
        <span>Ask Ollama to tweak your day</span>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(message);
        }}
      >
        <Input
          ref={inputRef}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="e.g. block 15 min at 5pm to call mom"
          disabled={patch.isPending}
          className="text-sm"
        />
        <Button type="submit" size="sm" disabled={patch.isPending || !message.trim()}>
          {patch.isPending ? (
            <>
              <Sparkles className="mr-1.5 h-3.5 w-3.5 animate-pulse" /> Thinking…
            </>
          ) : (
            <>
              <Send className="mr-1.5 h-3.5 w-3.5" /> Ask
            </>
          )}
        </Button>
      </form>

      {!patch.isPending && !lastReply && (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setMessage(s);
                inputRef.current?.focus();
              }}
              className="rounded-full border border-border/60 bg-card/30 px-2.5 py-1 text-[11px] text-muted-foreground transition hover:border-foreground/30 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {lastReply && (
        <div className="relative space-y-1 rounded-md border border-border/60 bg-card/40 p-2.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setLastReply(null);
              setLastRejections([]);
            }}
            className="absolute right-1.5 top-1.5 rounded p-0.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
            aria-label="Dismiss AI reply"
          >
            <X className="h-3 w-3" />
          </button>
          <div className="pr-5 text-foreground/90">{lastReply}</div>
          {lastRejections.length > 0 && (
            <ul className="list-disc pl-4 text-[11px] text-amber-500">
              {lastRejections.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
