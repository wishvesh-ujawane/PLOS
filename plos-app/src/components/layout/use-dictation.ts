"use client";

import * as React from "react";
import { dictationProblem } from "@/lib/dictation";

/** The part of the browser's Web Speech API used here; TypeScript doesn't ship it. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
type RecognitionClass = new () => Recognition;

/** A session that ends sooner than this without a word isn't started again. */
const MIN_SESSION_MS = 1000;

function recognitionClass(): RecognitionClass | undefined {
  if (typeof window === "undefined") return undefined;
  const speech = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
}

const never = () => () => {};

/**
 * Speech to text with the browser's own service: free, and no audio reaches PLOS.
 * `onHeard` gets each finished phrase. It keeps listening until stopped or silent.
 */
export function useDictation(onHeard: (words: string) => void) {
  // False on the server and the first paint, so the markup matches.
  const supported = React.useSyncExternalStore(
    never,
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [listening, setListening] = React.useState(false);
  const [interim, setInterim] = React.useState("");
  const [problem, setProblem] = React.useState<string | null>(null);
  const active = React.useRef<Recognition | null>(null);
  const wanted = React.useRef(false);
  const heard = React.useRef(onHeard);
  React.useEffect(() => {
    heard.current = onHeard;
  });

  // Leaving the screen turns the microphone off.
  React.useEffect(
    () => () => {
      wanted.current = false;
      active.current?.abort();
    },
    [],
  );

  function start() {
    const Speech = recognitionClass();
    if (!Speech || wanted.current) return;
    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    let startedAt = 0;
    let spoke = false;
    // Some browsers report a finished phrase more than once.
    let taken = 0;

    recognition.onresult = (event) => {
      let pending = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]!;
        if (!result.isFinal) pending += result[0].transcript;
        else if (i >= taken) {
          taken = i + 1;
          spoke = true;
          heard.current(result[0].transcript);
        }
      }
      setInterim(pending);
    };
    recognition.onerror = (event) => {
      wanted.current = false;
      setProblem(dictationProblem(event.error));
    };
    const begin = () => {
      startedAt = Date.now();
      spoke = false;
      taken = 0;
      recognition.start();
    };
    recognition.onend = () => {
      setInterim("");
      // Browsers end a long session by themselves; carry on unless it ends at once.
      if (wanted.current && (spoke || Date.now() - startedAt >= MIN_SESSION_MS)) {
        try {
          return begin();
        } catch {
          setProblem(dictationProblem("unknown"));
        }
      }
      wanted.current = false;
      active.current = null;
      setListening(false);
    };

    setProblem(null);
    try {
      active.current = recognition;
      wanted.current = true;
      begin();
      setListening(true);
    } catch {
      wanted.current = false;
      setProblem(dictationProblem("unknown"));
    }
  }

  /** Stops listening; words already spoken still arrive. */
  function stop() {
    wanted.current = false;
    active.current?.stop();
  }

  return { supported, listening, interim, problem, start, stop };
}
