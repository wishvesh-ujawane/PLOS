"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { notify } from "@/components/ui/toast";
import { ApiError } from "@/lib/query";
import { useUndoAction, type ActionChip } from "./use-chat";

const NOUNS: Record<string, string> = {
  "task.create": "task",
  "idea.create": "idea",
  "goal.create": "goal",
};

/**
 * Action chips under an assistant message (DESIGN §8.21, §3.5): "Saved task: …"
 * with Undo while the window is open, or "Needs approval: …" (dashed) linking
 * to Approvals.
 */
export function ActionChips({ chips, sessionId }: { chips: ActionChip[]; sessionId: string }) {
  const undo = useUndoAction(sessionId);
  // Read once per mount: whether the 24 h undo window is still open.
  const [now] = React.useState(Date.now);
  if (chips.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="What PLOS did">
      {chips.map((chip) => {
        const noun = NOUNS[chip.type] ?? "item";
        const pending = chip.status === "PENDING";
        const canUndo =
          chip.status === "APPLIED" &&
          chip.undoUntil !== null &&
          new Date(chip.undoUntil).getTime() > now;
        const label = pending
          ? `Needs approval: ${chip.title}`
          : chip.status === "UNDONE"
            ? `Undone: ${chip.title}`
            : chip.status === "REJECTED" || chip.status === "EXPIRED"
              ? `Not saved: ${chip.title}`
              : `Saved ${noun}: ${chip.title}`;
        return (
          <li
            key={chip.id}
            className={cn(
              "inline-flex max-w-full items-center gap-2 rounded-md px-3 py-1.5 text-small",
              pending
                ? "border border-dashed border-line-strong bg-surface"
                : chip.status === "APPLIED" || chip.status === "APPROVED"
                  ? "bg-accent-soft"
                  : "bg-surface-sunken text-ink-muted",
            )}
          >
            <Link href={chip.link} className="truncate hover:underline">
              {label}
            </Link>
            {canUndo ? (
              <button
                type="button"
                className="shrink-0 font-semibold text-accent hover:underline disabled:opacity-50"
                disabled={undo.isPending}
                onClick={() =>
                  undo.mutate(chip.id, {
                    onSuccess: () => notify(`Undone: ${chip.title}`),
                    onError: (err) =>
                      notify(err instanceof ApiError ? err.message : "Couldn't undo. Try again."),
                  })
                }
              >
                Undo
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
