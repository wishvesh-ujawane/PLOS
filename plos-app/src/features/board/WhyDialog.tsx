"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface WhyLine {
  factor: "urgency" | "importance" | "neglect" | "time_fit" | "effort" | "feedback";
  text: string;
  effect: "up" | "down" | "neutral";
}

const EFFECT = {
  up: { icon: ArrowUp, label: "Raised it", color: "text-accent" },
  down: { icon: ArrowDown, label: "Lowered it", color: "text-attention" },
  neutral: { icon: Minus, label: "No effect", color: "text-ink-muted" },
} as const;

const SOURCE_LABEL = {
  TASK: "Open tasks",
  GOAL_GAP: "Open goals",
  KEY_DATE: "Open the person",
  NUDGE: "Open it",
} as const;

/**
 * "Why am I seeing this?" (PRD principle 4, §8.3, F8; DESIGN §8.6): the facts
 * behind a ranked item's place, and a link to the data it came from.
 */
export function WhyDialog({
  item,
  onClose,
  onOpenSource,
}: {
  item: {
    title: string;
    kind: keyof typeof SOURCE_LABEL;
    reason: string;
    reasonSource: "RULE" | "AI";
    why: WhyLine[];
    linkUrl: string | null;
  } | null;
  onClose: () => void;
  onOpenSource: () => void;
}) {
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Why am I seeing this?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {item?.linkUrl ? <Button onClick={onOpenSource}>{SOURCE_LABEL[item.kind]}</Button> : null}
        </>
      }
    >
      {item ? (
        <div className="space-y-3">
          <p className="text-body font-semibold">{item.title}</p>
          <p className="text-small text-ink-muted">
            {item.reason}
            {item.reasonSource === "AI" ? " (worded by AI from the facts below)" : ""}
          </p>
          {item.why.length === 0 ? (
            <p className="text-body text-ink-muted">
              The details appear the next time your Board updates.
            </p>
          ) : (
            <ul aria-label="Ranking factors" className="space-y-2">
              {item.why.map((line) => {
                const e = EFFECT[line.effect];
                return (
                  <li key={line.factor} className="flex items-start gap-2 text-body">
                    <e.icon aria-hidden="true" className={cn("mt-1 size-4 shrink-0", e.color)} />
                    <span>
                      <span className="sr-only">{e.label}: </span>
                      {line.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
