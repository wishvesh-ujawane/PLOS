"use client";

import * as React from "react";
import { AudioLines, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { useDictation } from "./use-dictation";

/** Set once the owner has read where speech is sent. A per-device convenience only. */
const AGREED_KEY = "plos:voice-agreed";

/**
 * "Speak" under a capture box or the chat composer (DESIGN §8.32). Nothing shows
 * where the browser can't. `mode` adds chat's voice mode beside it.
 */
export function VoiceInput({
  voice,
  mode,
}: {
  voice: Pick<
    ReturnType<typeof useDictation>,
    "supported" | "listening" | "interim" | "problem" | "start" | "stop"
  >;
  mode?: { on: boolean; turnOn: () => void; turnOff: () => void };
}) {
  // What to do once the notice is accepted.
  const [asking, setAsking] = React.useState<(() => void) | null>(null);
  if (!voice.supported) return null;

  /** Runs `action` now, or after the owner has read the notice. */
  function allowed(action: () => void) {
    if (window.localStorage.getItem(AGREED_KEY)) action();
    else setAsking(() => action);
  }

  return (
    <div className="space-y-2">
      {asking ? (
        <Notice tone="neutral">
          <p>
            Your browser turns speech into text and may send the audio to its maker, such as Google
            or Apple. PLOS keeps only the text.
            {mode ? " In voice mode, replies are read aloud by a voice from your browser." : null}
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                window.localStorage.setItem(AGREED_KEY, "yes");
                setAsking(null);
                asking();
              }}
            >
              Agree and start
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
          </div>
        </Notice>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => (voice.listening ? voice.stop() : allowed(voice.start))}
          >
            {voice.listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
            {voice.listening ? "Stop listening" : "Speak"}
          </Button>
          {mode ? (
            <Button
              type="button"
              size="sm"
              variant={mode.on ? "secondary" : "ghost"}
              aria-pressed={mode.on}
              onClick={() => (mode.on ? mode.turnOff() : allowed(mode.turnOn))}
            >
              <AudioLines aria-hidden="true" />
              Voice mode
            </Button>
          ) : null}
        </div>
      )}
      <p role="status" className="text-small text-ink-muted">
        {voice.listening ? `Listening… ${voice.interim}` : null}
      </p>
      {voice.problem ? <Notice tone="danger">{voice.problem}</Notice> : null}
    </div>
  );
}
