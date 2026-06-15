"use client";

import { useMemo, useState } from "react";
import { Bot, Check, X, AlertCircle, Calendar } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { BLOCK_KIND_META } from "./kindMeta";
import { minToHHMM } from "@/lib/planning/timeBlocks";
import type { PlanProposal, PlanProposalBlock } from "@/hooks/useTimeBlocks";

interface Props {
  /** One proposal per day in the range. Empty `blocks` = LLM failure or nothing to add. */
  proposals: PlanProposal[];
  pending: boolean;
  /** Called per-day with the user-picked subset; component manages calling it for each non-empty day on "Accept all". */
  onAcceptDay: (date: string, workMode: PlanProposal["workMode"], blocks: PlanProposalBlock[]) => Promise<void> | void;
  onDiscard: () => void;
}

/**
 * Multi-day review panel (ADL #26).
 *
 * Wraps N day-tabs around the same per-block review affordances as the
 * single-day `AIPlanReviewPanel`. Each tab carries its own selection set.
 *
 * "Accept all selected days" fires `onAcceptDay` sequentially per non-empty
 * day so the parent can show a per-day toast and so a failure on day K
 * doesn't roll back days 1..K-1.
 */
export function WeekPlanReviewPanel({ proposals, pending, onAcceptDay, onDiscard }: Props) {
  const sortedProposals = useMemo(
    () => [...proposals].sort((a, b) => a.date.localeCompare(b.date)),
    [proposals],
  );

  const [activeDate, setActiveDate] = useState<string>(
    sortedProposals[0]?.date ?? "",
  );

  // Per-day selection: dateISO → Set<blockId>. Initial = all blocks selected.
  const [selectionByDate, setSelectionByDate] = useState<Record<string, Set<string>>>(
    () => {
      const initial: Record<string, Set<string>> = {};
      for (const p of sortedProposals) {
        initial[p.date] = new Set(p.blocks.map((b) => b.id));
      }
      return initial;
    },
  );

  const active = sortedProposals.find((p) => p.date === activeDate) ?? sortedProposals[0];
  if (!active) return null;

  function toggle(date: string, blockId: string) {
    setSelectionByDate((prev) => {
      const next = { ...prev };
      const set = new Set(next[date] ?? []);
      if (set.has(blockId)) set.delete(blockId);
      else set.add(blockId);
      next[date] = set;
      return next;
    });
  }

  function selectedCountFor(date: string) {
    return selectionByDate[date]?.size ?? 0;
  }

  async function handleAcceptAll() {
    for (const p of sortedProposals) {
      const picked = p.blocks.filter((b) => selectionByDate[p.date]?.has(b.id));
      if (picked.length === 0) continue;
      await onAcceptDay(p.date, p.workMode, picked);
    }
  }

  const totalSelected = sortedProposals.reduce(
    (sum, p) => sum + selectedCountFor(p.date),
    0,
  );
  const sortedActiveBlocks = [...active.blocks].sort((a, b) => a.startMin - b.startMin);
  const activeSelection = selectionByDate[active.date] ?? new Set<string>();

  return (
    <Card className="overflow-hidden border-plos-ideas/40 bg-plos-ideas/5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-plos-ideas/20 bg-plos-ideas/10 p-4">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-plos-ideas/20 text-plos-ideas">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">AI week proposal</h3>
              <Badge variant="outline" className="text-xs">
                {sortedProposals.length} day{sortedProposals.length === 1 ? "" : "s"}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {totalSelected} block{totalSelected === 1 ? "" : "s"} selected
              </Badge>
            </div>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Review each day. Un-check anything you don&apos;t want, then accept the whole week at once.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" onClick={onDiscard} disabled={pending}>
            <X className="mr-1.5 h-4 w-4" /> Discard
          </Button>
          <Button
            size="sm"
            onClick={handleAcceptAll}
            disabled={pending || totalSelected === 0}
          >
            <Check className="mr-1.5 h-4 w-4" />
            {pending ? "Saving…" : `Accept ${totalSelected} across week`}
          </Button>
        </div>
      </div>

      {/* Day tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-plos-ideas/20 bg-background/40 px-2 py-1.5">
        {sortedProposals.map((p) => {
          const isActive = p.date === active.date;
          const sel = selectedCountFor(p.date);
          const isEmpty = p.blocks.length === 0;
          const isFailure = isEmpty && p.notes.some((n) => n.toLowerCase().includes("failed"));
          const label = formatDayTab(p.date);
          return (
            <button
              key={p.date}
              type="button"
              onClick={() => setActiveDate(p.date)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                isActive
                  ? "bg-plos-ideas/20 text-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              <span>{label}</span>
              {isFailure ? (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                  failed
                </Badge>
              ) : isEmpty ? (
                <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                  empty
                </Badge>
              ) : (
                <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                  {sel}/{p.blocks.length}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Active day's summary + notes */}
      {active.summary && (
        <p className="border-b border-plos-ideas/20 px-4 py-2 text-sm text-muted-foreground">
          {active.summary}
        </p>
      )}
      {active.notes.length > 0 && (
        <div className="flex items-start gap-2 border-b border-plos-ideas/20 bg-amber-500/5 px-4 py-2 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <ul className="space-y-0.5">
            {active.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Active day's blocks */}
      {sortedActiveBlocks.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
          <Bot className="h-6 w-6" />
          <p>No blocks for this day.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {sortedActiveBlocks.map((b) => {
            const meta = BLOCK_KIND_META[b.kind];
            const isOn = activeSelection.has(b.id);
            return (
              <li
                key={b.id}
                className={cn(
                  "flex items-start gap-3 px-4 py-3 transition-opacity",
                  !isOn && "opacity-50",
                )}
              >
                <div className="pt-0.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isOn}
                    aria-label={`Include ${b.title}`}
                    onClick={() => toggle(active.date, b.id)}
                    className={cn(
                      "grid h-5 w-5 place-items-center rounded border transition-colors",
                      isOn
                        ? "border-plos-ideas bg-plos-ideas text-white"
                        : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {isOn && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className={cn("mt-1 h-10 w-1 shrink-0 rounded-full", meta.bar)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {minToHHMM(b.startMin)}–{minToHHMM(b.endMin)}
                    </span>
                    <span className="font-medium">{b.title}</span>
                    <Badge variant="outline" className={cn("text-[10px]", meta.text)}>
                      {meta.label}
                    </Badge>
                  </div>
                  {b.reason && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{b.reason}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function formatDayTab(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // Compact tab label: "Mon, 15 Jun" — weekday + day + short month, in IST.
  // Avoids ordinals here because tabs are width-constrained.
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(date);
  const dayMonth = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(date);
  return `${weekday}, ${dayMonth}`;
}
