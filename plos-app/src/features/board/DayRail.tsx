"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KIND_META } from "@/features/planning/kinds";
import { dayRail, rangeLabel } from "@/features/planning/timeline";
import { useNowMinutes } from "@/features/planning/use-planning";
import { formatDay, formatMinutes } from "@/lib/dates";
import type { BlockKind } from "@/lib/planning";
import { cn } from "@/lib/utils";

/** The fields of a Board `dayBlocks` entry the rail shows (API §7.3). */
export interface RailBlock {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  done: boolean;
  containerId: string | null;
}

/**
 * "Your day" on the Board (FR-BRD-11, DESIGN §8.26 day rail): the whole day
 * plan as a short read-only list, opened at the current time.
 */
export function DayRail({
  date,
  isToday,
  blocks,
}: {
  date: string;
  isToday: boolean;
  blocks: readonly RailBlock[];
}) {
  const nowMin = useNowMinutes(isToday);
  const { rows, nextId, lineAt } = dayRail(blocks, nowMin ?? null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const anchorRef = React.useRef<HTMLLIElement>(null);

  // The line appears once the browser knows the time, just after the first render.
  const hasNow = nowMin !== undefined;
  React.useEffect(() => {
    const box = scrollRef.current;
    const anchor = anchorRef.current;
    if (!box || !anchor) return;
    box.scrollTop = Math.max(0, anchor.offsetTop - box.clientHeight / 3);
    // Only when the day opens, so the minute tick never moves the scroll.
  }, [date, hasNow]);

  const nowLine =
    nowMin !== undefined ? (
      <li ref={anchorRef} className="flex items-center gap-2 py-1">
        <LiveDot />
        <span aria-hidden="true" className="h-0.5 flex-1 rounded-full bg-accent/70" />
        <span className="shrink-0 text-small font-semibold text-accent">
          Now · {formatMinutes(nowMin)}
        </span>
      </li>
    ) : null;

  return (
    <Card as="section" aria-labelledby="your-day">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle as="h2" id="your-day">
          Your day
        </CardTitle>
        <Link href="/planning" className="text-small font-semibold text-accent hover:underline">
          Open Planning
        </Link>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-body text-ink-muted">
            No plan for today yet.{" "}
            <Link href="/planning" className="font-semibold text-accent underline">
              Plan your day
            </Link>
          </p>
        ) : (
          <div
            ref={scrollRef}
            role="region"
            aria-label={`Day plan for ${formatDay(date, { weekday: true })}`}
            tabIndex={0}
            className="relative max-h-[70dvh] overflow-y-auto rounded-md"
          >
            <ol className="stagger">
              {rows.map((row, i) => {
                const { block, state, tasks } = row;
                const meta = KIND_META[block.kind];
                const Icon = meta.icon;
                const isNow = state === "now";
                return (
                  <React.Fragment key={block.id}>
                    {lineAt === i ? nowLine : null}
                    <li
                      ref={isNow ? anchorRef : undefined}
                      aria-current={isNow ? "time" : undefined}
                      className={cn(
                        "rounded-md px-3 py-2.5 transition-colors duration-200",
                        isNow
                          ? "my-1 border border-accent-line bg-accent-soft shadow-[0_0_24px_-12px_var(--accent)]"
                          : "border-b border-line hover:bg-surface-sunken",
                        meta.focus && !isNow && "border-l-2 border-l-accent-line",
                      )}
                    >
                      <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted tabular">
                        {rangeLabel(block.startMin, block.endMin)}
                        {isNow ? (
                          <span className="inline-flex items-center gap-1.5 text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
                            <LiveDot />
                            Now
                          </span>
                        ) : null}
                        {block.id === nextId ? (
                          <span className="rounded-full border border-line-strong px-1.5 text-eyebrow font-semibold uppercase">
                            Next
                          </span>
                        ) : null}
                      </p>
                      <RailTitle
                        title={block.title}
                        done={block.done}
                        past={state === "past"}
                        icon={<Icon aria-hidden="true" className="size-4 shrink-0" />}
                        kind={meta.label}
                      />
                      {tasks.length > 0 ? (
                        <ul className="mt-1 space-y-0.5 pl-6">
                          {tasks.map((t) => (
                            <li key={t.id} className="flex items-baseline gap-2 text-small">
                              <span className="shrink-0 text-ink-muted tabular">
                                {formatMinutes(t.startMin)}
                              </span>
                              <RailTitle
                                title={t.title}
                                done={t.done}
                                past={nowMin !== undefined && t.endMin <= nowMin}
                                small
                              />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  </React.Fragment>
                );
              })}
              {lineAt === rows.length ? nowLine : null}
            </ol>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** A dot that pings, so "now" looks live (DESIGN §11.2). */
function LiveDot() {
  return (
    <span aria-hidden="true" className="relative inline-grid size-2.5 shrink-0 place-items-center">
      <span className="absolute inset-0 animate-[plos-ping_1.8s_var(--ease-enter)_infinite] rounded-full bg-accent" />
      <span className="relative size-2.5 rounded-full bg-accent" />
    </span>
  );
}

function RailTitle({
  title,
  done,
  past,
  icon,
  kind,
  small = false,
}: {
  title: string;
  done: boolean;
  past: boolean;
  icon?: React.ReactNode;
  kind?: string;
  small?: boolean;
}) {
  return (
    <p
      className={cn(
        "flex min-w-0 items-center gap-1.5",
        small ? "text-small" : "text-body font-semibold",
        (done || past) && "text-ink-muted",
      )}
    >
      {icon}
      {kind ? <span className="sr-only">{kind}: </span> : null}
      <span className={cn("truncate", done && "line-through")}>{title}</span>
      {done ? (
        <>
          <Check aria-hidden="true" className="size-4 shrink-0 text-accent" />
          <span className="sr-only">(done)</span>
        </>
      ) : null}
    </p>
  );
}
