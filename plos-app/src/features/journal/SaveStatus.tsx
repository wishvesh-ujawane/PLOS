"use client";

import { cn } from "@/lib/utils";
import { SAVE_LABELS, type SaveState } from "./use-journal";

/** Autosave status for the daily entry and the journal (DESIGN §11.4). */
export function SaveStatus({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <p
      role="status"
      className={cn(
        "text-small",
        state === "conflict" || state === "error" ? "text-danger" : "text-ink-muted",
      )}
    >
      {SAVE_LABELS[state]}
      {state === "conflict" ? (
        <>
          {" "}
          <button type="button" className="underline" onClick={() => window.location.reload()}>
            Reload
          </button>
        </>
      ) : null}
    </p>
  );
}
