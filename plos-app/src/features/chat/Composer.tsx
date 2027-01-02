"use client";

import * as React from "react";
import { ArrowUp, Square } from "lucide-react";
import { VoiceInput } from "@/components/layout/VoiceInput";
import { ENTER_SENDS_QUERY } from "@/components/layout/submit-on-enter";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { isPersonaId, PERSONA_OPTIONS, type PersonaId } from "@/lib/chat";
import { useMediaQuery } from "@/lib/use-media-query";
import { MESSAGE_MAX, type Drafts } from "./drafts";
import type { VoiceChat } from "./use-voice-chat";

const MAX_LINES = 6;

/**
 * Composer (DESIGN §8.21): persona select on the left, a multi-line input
 * that grows to 6 lines, Send (or Stop while a reply is written). Enter sends
 * on desktop; Shift+Enter (and Enter on mobile) adds a new line.
 */
export function Composer({
  chatId,
  drafts,
  persona,
  onPersonaChange,
  onSend,
  onStop,
  streaming,
  voice,
}: {
  chatId: string;
  /** Holds the text, so it outlives this chat being closed. */
  drafts: Drafts;
  persona: PersonaId;
  onPersonaChange: (persona: PersonaId) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
  voice: VoiceChat;
}) {
  const desktop = useMediaQuery(ENTER_SENDS_QUERY);
  const read = () => drafts.get(chatId);
  const text = React.useSyncExternalStore(drafts.subscribe, read, read);
  const ref = React.useRef<HTMLTextAreaElement>(null);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_LINES + 16)}px`;
  }, [text]);

  const write = (value: string) => drafts.set(chatId, value);

  const send = () => {
    const value = text.trim();
    // Words still being heard would be left behind.
    if (!value || streaming || voice.input.listening || value.length > MESSAGE_MAX) return;
    write("");
    onSend(value);
  };

  const personaOptions = PERSONA_OPTIONS.some((p) => p.id === persona)
    ? PERSONA_OPTIONS
    : [...PERSONA_OPTIONS, { id: persona, label: "Builder", description: "" }];

  return (
    <form
      className="space-y-2 rounded-lg border border-line bg-surface p-3 shadow-[0_8px_30px_-18px_var(--shadow-color)] transition-colors duration-200 focus-within:border-accent-line"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="sr-only" htmlFor="chat-input">
        Message
      </label>
      <Textarea
        id="chat-input"
        ref={ref}
        rows={1}
        value={text}
        maxLength={MESSAGE_MAX}
        placeholder="Ask anything, or say what to add"
        className="min-h-11 w-full resize-none border-0 bg-transparent px-1 tablet:min-h-10"
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (desktop && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <VoiceInput voice={voice.input} mode={voice.mode} />
      <div className="flex items-center justify-between gap-2">
        <label className="sr-only" htmlFor="chat-persona">
          Persona
        </label>
        <Select
          id="chat-persona"
          className="w-auto shrink-0"
          value={persona}
          onChange={(e) => isPersonaId(e.target.value) && onPersonaChange(e.target.value)}
        >
          {personaOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        {streaming ? (
          <Button type="button" variant="secondary" size="icon" aria-label="Stop" onClick={onStop}>
            <Square aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!text.trim() || voice.input.listening}
          >
            <ArrowUp aria-hidden="true" />
          </Button>
        )}
      </div>
    </form>
  );
}
