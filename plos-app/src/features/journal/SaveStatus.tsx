"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SAVE_LABELS, type SaveState } from "./use-journal";

/**
 * Autosave status for the daily entry and the journal (DESIGN §9.4). When the
 * day changed on another device it asks what to keep; nothing is dropped until
 * the owner chooses.
 */
export function SaveStatus({
  state,
  keepLabel,
  onKeepMine,
  onUseOther,
}: {
  state: SaveState;
  /** e.g. "Keep both". */
  keepLabel: string;
  onKeepMine: () => Promise<unknown>;
  onUseOther: () => Promise<unknown>;
}) {
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  if (state === "idle") return null;

  const choose = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      await run();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <p
        role="status"
        className={cn(
          "text-small",
          state === "conflict" || state === "error" ? "text-danger" : "text-ink-muted",
        )}
      >
        {failed ? "Couldn't reach PLOS. Your text is still here. Try again." : SAVE_LABELS[state]}
      </p>
      {state === "conflict" ? (
        <>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void choose(onKeepMine)}
          >
            {keepLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void choose(onUseOther)}
          >
            Use the other version
          </Button>
        </>
      ) : null}
    </div>
  );
}
