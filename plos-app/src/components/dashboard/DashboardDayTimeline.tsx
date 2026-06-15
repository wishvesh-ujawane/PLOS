"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  Sparkles,
  Target,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDateWithWeekday } from "@/lib/utils";
import { BLOCK_KIND_META } from "@/components/planning/kindMeta";
import { minToHHMM } from "@/lib/planning/timeBlocks";
import { usePlanningDay, type PlanningBlock } from "@/hooks/usePlanningDay";

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowMin(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

interface RowStatus {
  state: "past" | "now" | "next" | "future";
}

function statusOf(b: PlanningBlock, now: number, firstFutureId: string | null): RowStatus {
  if (b.endMin <= now) return { state: "past" };
  if (now >= b.startMin && now < b.endMin) return { state: "now" };
  if (b.id === firstFutureId) return { state: "next" };
  return { state: "future" };
}

/**
 * Dashboard widget — shows today's full plan in a scrollable list and
 * highlights whichever block contains the current minute. Auto-scrolls
 * the highlighted block into view on mount, and re-evaluates every 60s
 * so the highlight walks down the day without a page refresh. (M2.6.)
 */
export function DashboardDayTimeline() {
  const date = todayISO();
  const { data, isLoading } = usePlanningDay(date);
  const [now, setNow] = useState(() => nowMin());
  const scrollerRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLAnchorElement>(null);

  // Walk the highlight forward every minute (cheap, no refetch).
  useEffect(() => {
    const tick = () => setNow(nowMin());
    const interval = setInterval(tick, 60_000);
    return () => clearInterval(interval);
  }, []);

  const blocks = data?.blocks ?? [];
  const topPriorities = data?.topPriorities ?? [];

  // The "next" block = the first block whose start is strictly in the
  // future, used as a fallback highlight when no block is currently active.
  const firstFutureId = useMemo(() => {
    const next = blocks.find((b) => b.startMin > now);
    return next?.id ?? null;
  }, [blocks, now]);

  const hasActiveNow = blocks.some((b) => now >= b.startMin && now < b.endMin);

  // Auto-scroll the active row into view once data lands.
  useEffect(() => {
    if (!data || !activeRowRef.current || !scrollerRef.current) return;
    const scroller = scrollerRef.current;
    const row = activeRowRef.current;
    const rowOffset = row.offsetTop - scroller.offsetTop;
    const target = rowOffset - scroller.clientHeight / 2 + row.clientHeight / 2;
    scroller.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
    // We deliberately depend only on data + the highlighted id — re-running
    // every minute would yank the user's scroll position around.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, hasActiveNow ? "now" : firstFutureId]);

  if (isLoading) {
    return (
      <Card className="space-y-2 p-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-[420px] w-full" />
      </Card>
    );
  }

  if (blocks.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center gap-2 p-6 text-center">
        <CalendarDays className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">No template for today yet</p>
        <Link
          href="/planning"
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
        >
          Set up your day template <ChevronRight className="h-3 w-3" />
        </Link>
      </Card>
    );
  }

  // "Monday, 15th June 2026" — weekday + ordinal date in IST.
  const dateLabel = formatDateWithWeekday(new Date());

  return (
    <Card className="space-y-3 p-3">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Clock className="h-4 w-4 text-primary" /> Your day
          </h2>
          <p className="truncate text-[11px] text-muted-foreground">
            {dateLabel}
          </p>
          {data?.workMode && (
            <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-primary">
              {data.workMode}
            </span>
          )}
        </div>
        <Link
          href="/planning"
          className="shrink-0 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          Planner <ChevronRight className="h-3 w-3" />
        </Link>
      </header>

      {topPriorities.length > 0 && (
        <div className="rounded-md border border-border/60 bg-card/40 p-2">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
            <Target className="h-3 w-3" /> Top priorities
          </div>
          <ol className="ml-4 list-decimal space-y-0.5 text-xs">
            {topPriorities.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Scrollable list — confined to viewport on lg+ so it scrolls
          independently inside the sticky side rail without hijacking the
          page scroll. */}
      <div
        ref={scrollerRef}
        className="max-h-[60vh] lg:max-h-[calc(100vh-12rem)] space-y-1.5 overflow-y-auto pr-1"
      >
        {blocks.map((b) => {
          const meta = BLOCK_KIND_META[b.kind];
          const status = statusOf(b, now, hasActiveNow ? null : firstFutureId);
          const isHighlighted = status.state === "now" || status.state === "next";
          return (
            <Link
              ref={isHighlighted ? activeRowRef : undefined}
              key={b.id}
              href={`/planning?date=${date}`}
              className={cn(
                "flex items-stretch gap-2 rounded-md border border-border/60 bg-card/30 p-1.5 transition hover:border-foreground/30",
                meta.bg,
                status.state === "past" && "opacity-50",
                status.state === "now" && "ring-2 ring-primary/70 shadow-[0_0_0_4px] shadow-primary/10",
                status.state === "next" && "ring-1 ring-foreground/30",
              )}
            >
              <div className={cn("w-1 shrink-0 rounded-full", meta.bar)} />
              <div className="flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn("text-[11px] font-medium", meta.text)}>
                    {minToHHMM(b.startMin)}–{minToHHMM(b.endMin)}
                  </span>
                  {status.state === "now" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-primary">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> Now
                    </span>
                  )}
                  {status.state === "next" && !hasActiveNow && (
                    <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-foreground/70">
                      Next
                    </span>
                  )}
                  {b.source === "AI" && (
                    <Sparkles className="h-3 w-3 text-foreground/40" />
                  )}
                  {b.locked && <Lock className="h-3 w-3 text-foreground/40" />}
                  {b.completed && (
                    <CheckCircle2 className="h-3 w-3 text-foreground/40" />
                  )}
                </div>
                <p className="truncate text-xs font-medium">{b.title}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
