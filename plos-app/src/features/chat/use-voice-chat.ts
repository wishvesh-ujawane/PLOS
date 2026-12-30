"use client";

import * as React from "react";
import { useDictation } from "@/components/layout/use-dictation";
import { appendSpoken, nextToSpeak } from "@/lib/dictation";
import { MESSAGE_MAX, type Drafts } from "./drafts";
import type { TypedReply } from "./use-typed-reply";

/** A pause this long after speaking ends the owner's turn in voice mode. */
const PAUSE_MS = 1600;

/** An on-device voice keeps the reply's text on the device; Indian English first. */
function pickVoice(): SpeechSynthesisVoice | undefined {
  const english = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const rank = (v: SpeechSynthesisVoice) =>
    (v.localService ? 2 : 0) + (v.lang.replace("_", "-") === "en-IN" ? 1 : 0);
  return english.sort((a, b) => rank(b) - rank(a))[0];
}

/**
 * Speaking in chat (DESIGN §8.21). "Speak" fills the message box. Voice mode
 * takes turns: it sends after a pause, reads the reply as it arrives, then
 * listens again. The microphone is off while PLOS talks, so it can't hear itself.
 */
export function useVoiceChat({
  chatId,
  drafts,
  reply,
  streaming,
  send,
}: {
  chatId: string;
  drafts: Drafts;
  reply: TypedReply;
  streaming: boolean;
  send: (text: string) => void;
}) {
  const [on, setOn] = React.useState(false);
  const [heard, setHeard] = React.useState(0);
  const [talking, setTalking] = React.useState(0);
  const dictation = useDictation((words) => {
    drafts.set(chatId, appendSpoken(drafts.get(chatId), words).slice(0, MESSAGE_MAX));
    setHeard((n) => n + 1);
  });
  const { listening, interim } = dictation;
  const sendNext = React.useRef(false);
  // The reply already on screen when voice mode starts isn't read out.
  const read = React.useRef({ id: null as string | null, text: "", upto: 0 });
  const listenAfter = React.useRef(false);
  const queue = React.useRef(new Set<SpeechSynthesisUtterance>());

  const hush = React.useCallback(() => {
    queue.current.clear();
    window.speechSynthesis?.cancel();
    setTalking(0);
  }, []);
  React.useEffect(() => hush, [hush]);

  const say = React.useCallback((text: string) => {
    if (!window.speechSynthesis) return;
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    if (voice) utterance.voice = voice;
    const done = () => {
      queue.current.delete(utterance);
      setTalking(queue.current.size);
    };
    utterance.onend = done;
    utterance.onerror = done;
    // Held until it ends: some browsers drop the events of a forgotten utterance.
    queue.current.add(utterance);
    setTalking(queue.current.size);
    window.speechSynthesis.speak(utterance);
  }, []);

  const stopRef = React.useRef(dictation.stop);
  React.useEffect(() => {
    stopRef.current = dictation.stop;
  });

  // A pause after some words ends the turn.
  React.useEffect(() => {
    if (!on || !listening || heard === 0 || interim) return;
    const timer = setTimeout(() => {
      sendNext.current = true;
      stopRef.current();
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [on, listening, heard, interim]);

  // Sent once the microphone has closed, so the last words are in.
  React.useEffect(() => {
    if (listening || !sendNext.current) return;
    sendNext.current = false;
    const text = drafts.get(chatId).trim();
    if (!text || streaming) return;
    drafts.set(chatId, "");
    send(text);
  }, [listening, streaming, chatId, drafts, send]);

  // Reads the reply sentence by sentence, without waiting for the typing on screen.
  React.useEffect(() => {
    if (!on || !reply.id || !reply.full) return;
    if (read.current.id !== reply.id) {
      read.current = { id: reply.id, text: "", upto: 0 };
      listenAfter.current = true;
    } else if (!reply.full.startsWith(read.current.text)) {
      // The saved reply differs from what streamed (a safety replacement): read that one.
      hush();
      read.current = { id: reply.id, text: "", upto: 0 };
    }
    const next = nextToSpeak(reply.full, read.current.upto, !streaming);
    read.current.upto = next.upto;
    read.current.text = reply.full.slice(0, next.upto);
    if (next.say) say(next.say);
  }, [on, reply.id, reply.full, streaming, say, hush]);

  // The owner's turn again.
  React.useEffect(() => {
    if (!on || streaming || talking > 0 || listening || !listenAfter.current) return;
    listenAfter.current = false;
    setHeard(0);
    dictation.start();
  }, [on, streaming, talking, listening, dictation]);

  const startListening = () => {
    hush();
    listenAfter.current = false;
    sendNext.current = false;
    setHeard(0);
    dictation.start();
  };
  const stopListening = () => {
    // Stopped by hand: the words stay in the box to check.
    setHeard(0);
    dictation.stop();
  };

  return {
    input: { ...dictation, start: startListening, stop: stopListening },
    mode: {
      on,
      turnOn: () => {
        read.current = { id: reply.id, text: reply.full, upto: reply.full.length };
        setOn(true);
        startListening();
      },
      turnOff: () => {
        setOn(false);
        listenAfter.current = false;
        sendNext.current = false;
        hush();
        dictation.stop();
      },
    },
    hush,
  };
}

export type VoiceChat = ReturnType<typeof useVoiceChat>;
