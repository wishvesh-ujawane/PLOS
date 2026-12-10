"use client";

import { Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCountUp } from "@/lib/use-count-up";
import { cn } from "@/lib/utils";
import { KIND_META, WORK_MODE_NAMES } from "./kinds";
import { rangeLabel } from "./timeline";
import type { Block } from "./use-planning";
import type { WorkMode } from "@/lib/planning";
import { formatMinutes } from "@/lib/dates";

/**
 * "Day at a glance" (DESIGN §14.4a): blocks done as a count-up and a segment
 * per block, and the block happening now. Read-only; it summarises the plan.
 */
export function DayGlance({
  blocks,
  workMode,
  nowMin,
}: {
  blocks: readonly Block[];
  workMode: WorkMode;
  nowMin: number | undefined;
}) {
  const top = blocks.filter((b) => !b.containerId).sort((a, b) => a.startMin - b.startMin);
  const done = top.filter((b) => b.done).length;
  const shown = useCountUp(done);
  const current =
    nowMin === undefined ? null : top.find((b) => b.startMin <= nowMin && nowMin < b.endMin);
  const CurrentIcon = current ? KIND_META[current.kind].icon : null;
  return (
    <Card as="section" variant="hero" aria-labelledby="glance-heading">
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="glance-heading"
            className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent"
          >
            Day at a glance
          </h2>
          <span className="rounded-sm bg-surface-sunken/60 px-2 py-0.5 text-small font-semibold text-accent">
            {WORK_MODE_NAMES[workMode]}
          </span>
        </div>
        <p
          role="img"
          aria-label={`${done} of ${top.length} blocks complete`}
          className="flex items-baseline gap-2"
        >
          <span className="text-hero font-semibold tabular">
            {shown}/{top.length}
          </span>
          <span className="text-body text-ink-muted">blocks complete</span>
        </p>
        <ol aria-hidden="true" className="flex gap-1">
          {top.map((b, i) => (
            <li
              key={b.id}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-500",
                b.done ? "bg-accent" : "bg-accent-line/60",
                b.id === current?.id &&
                  "animate-[plos-breathe_2.4s_ease-in-out_infinite] bg-accent",
              )}
              style={{ animationDelay: `${i * 40}ms` }}
            />
          ))}
        </ol>
        {current ? (
          <div className="flex items-center gap-3 rounded-md border border-accent-line bg-surface-sunken/50 px-3 py-2">
            <span aria-hidden="true" className="relative inline-grid size-2.5 place-items-center">
              <span className="absolute inset-0 animate-[plos-ping_1.8s_var(--ease-enter)_infinite] rounded-full bg-accent" />
              <span className="relative size-2.5 rounded-full bg-accent" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-body font-semibold">{current.title}</p>
              <p className="text-small text-ink-muted">
                Now · until {formatMinutes(current.endMin)}
              </p>
            </div>
            {CurrentIcon ? <CurrentIcon aria-hidden="true" className="size-4 text-accent" /> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Focus blocks of the day (deep work, exercise, learning), in time order. */
export function FocusBlocks({ blocks }: { blocks: readonly Block[] }) {
  const focus = blocks
    .filter((b) => !b.containerId && KIND_META[b.kind].focus)
    .sort((a, b) => a.startMin - b.startMin);
  if (focus.length === 0) return null;
  return (
    <Card as="section" aria-labelledby="focus-blocks-heading">
      <CardHeader>
        <CardTitle as="h2" id="focus-blocks-heading" className="flex items-center gap-2">
          <Target aria-hidden="true" className="size-5 text-accent" />
          Focus blocks
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="stagger divide-y divide-line">
          {focus.map((b) => {
            const Icon = KIND_META[b.kind].icon;
            return (
              <li key={b.id} className="flex items-center gap-3 py-2.5">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-body font-semibold", b.done && "line-through")}>
                    {b.title}
                  </p>
                  <p className="text-small text-ink-muted tabular">
                    {rangeLabel(b.startMin, b.endMin)}
                  </p>
                </div>
                <Icon aria-hidden="true" className="size-4 text-ink-muted" />
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
