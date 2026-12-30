"use client";

import * as React from "react";
import { reveal } from "@/lib/dictation";
import type { ChatMessage, LiveReply } from "./use-chat";

export interface TypedReply {
  /** The reply that arrived while this chat was open. */
  id: string | null;
  /** All of it received so far. */
  full: string;
  /** The part to show while it's still appearing; `null` once it's all there. */
  shown: string | null;
  /** Shows the rest at once (Stop). */
  finish: () => void;
}

/** Lets a new reply appear as if written, however fast it arrived (DESIGN §8.21). */
export function useTypedReply(live: LiveReply, list: ChatMessage[]): TypedReply {
  const [typing, setTyping] = React.useState<{ id: string; length: number } | null>(null);
  if (live.streaming && live.assistantMessageId && typing?.id !== live.assistantMessageId) {
    setTyping({ id: live.assistantMessageId, length: 0 });
  }
  const full = !typing
    ? ""
    : live.streaming
      ? live.text
      : (list.find((m) => m.id === typing.id)?.content ?? "");
  const behind = typing !== null && typing.length < full.length;

  const total = React.useRef(0);
  React.useEffect(() => {
    total.current = full.length;
  }, [full]);
  React.useEffect(() => {
    if (!behind) return;
    let before = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const ms = now - before;
      before = now;
      setTyping((t) => t && { ...t, length: reveal(t.length, total.current, ms) });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [behind]);

  return {
    id: typing?.id ?? null,
    full,
    shown: typing && (live.streaming || behind) ? full.slice(0, typing.length) : null,
    finish: () => setTyping((t) => t && { ...t, length: Number.MAX_SAFE_INTEGER }),
  };
}
