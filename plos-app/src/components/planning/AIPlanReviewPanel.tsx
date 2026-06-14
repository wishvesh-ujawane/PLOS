"use client";

import { useMemo, useState } from "react";
import { Bot, Check, Trash2, X, AlertCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BLOCK_KIND_META } from "./kindMeta";
import { minToHHMM } from "@/lib/planning/timeBlocks";
import type { PlanProposal, PlanProposalBlock } from "@/hooks/useTimeBlocks";

interface Props {
  proposal: PlanProposal;
  pending: boolean;
  onAccept: (blocks: PlanProposalBlock[]) => void;
  onDiscard: () => void;
}

/**
 * Review panel for an AI-proposed day plan (ADL #25).
 *
 * The proposal arrives already collision-free vs the user's locked/manual
 * blocks (server-side filter in lib/ai/planner.ts). All this panel does:
 *   - List the proposed blocks chronologically
 *   - Let the user un-check the ones they don't want
 *   - Hand the accepted subset back to the parent on "Accept"
 *
 * Nothing here writes to the DB — the parent calls useAcceptAiPlan().
 */
export function AIPlanReviewPanel({ proposal, pending, onAccept, onDiscard }: Props) {
  const sorted = useMemo(
    () => [...proposal.blocks].sort((a, b) => a.startMin - b.startMin),
    [proposal.blocks],
  );

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(sorted.map((b) => b.id)),
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleAccept() {
    const picked = sorted.filter((b) => selected.has(b.id));
    if (picked.length === 0) return;
    onAccept(picked);
  }

  const selectedCount = selected.size;
  const totalCount = sorted.length;

  return (
    <Card className="overflow-hidden border-plos-ideas/40 bg-plos-ideas/5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-plos-ideas/20 bg-plos-ideas/10 p-4">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-plos-ideas/20 text-plos-ideas">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">AI day proposal</h3>
              <Badge variant="outline" className="text-xs">
                {proposal.workMode}
              </Badge>
              <Badge variant="outline" className="text-xs">
                {selectedCount} of {totalCount} selected
              </Badge>
            </div>
            {proposal.summary && (
              <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                {proposal.summary}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onDiscard}
            disabled={pending}
          >
            <X className="mr-1.5 h-4 w-4" /> Discard
          </Button>
          <Button
            size="sm"
            onClick={handleAccept}
            disabled={pending || selectedCount === 0}
          >
            <Check className="mr-1.5 h-4 w-4" />
            {pending ? "Saving…" : `Accept ${selectedCount}`}
          </Button>
        </div>
      </div>

      {proposal.notes.length > 0 && (
        <div className="flex items-start gap-2 border-b border-plos-ideas/20 bg-amber-500/5 px-4 py-2 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <ul className="space-y-0.5">
            {proposal.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
          <Trash2 className="h-6 w-6" />
          <p>The AI didn&apos;t propose any blocks (everything collided with your existing schedule).</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {sorted.map((b) => {
            const meta = BLOCK_KIND_META[b.kind];
            const isOn = selected.has(b.id);
            return (
              <li
                key={b.id}
                className={`flex items-start gap-3 px-4 py-3 transition-opacity ${
                  isOn ? "" : "opacity-50"
                }`}
              >
                <div className="pt-0.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isOn}
                    aria-label={`Include ${b.title}`}
                    onClick={() => toggle(b.id)}
                    className={`grid h-5 w-5 place-items-center rounded border transition-colors ${
                      isOn
                        ? "border-plos-ideas bg-plos-ideas text-white"
                        : "border-border bg-background hover:bg-muted"
                    }`}
                  >
                    {isOn && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className={`mt-1 h-10 w-1 shrink-0 rounded-full ${meta.bar}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {minToHHMM(b.startMin)}–{minToHHMM(b.endMin)}
                    </span>
                    <span className="font-medium">{b.title}</span>
                    <Badge variant="outline" className={`text-[10px] ${meta.text}`}>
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
