"use client";

import { useMemo } from "react";
import { Lock, Sparkles, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BLOCK_KIND_META } from "./kindMeta";
import type { BlockKind, BlockSource } from "@/lib/validations/timeBlock";
import { minToHHMM } from "@/lib/planning/timeBlocks";

/**
 * Structural subset accepted by DayTimeline. Both `TimeBlockItem` (DB row)
 * and `MergedBlock` (template ∪ rows from /api/planning/day) satisfy this.
 */
export interface TimelineBlock {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  notes: string | null;
  flex: boolean;
  locked: boolean;
  completed: boolean;
  source: BlockSource;
}

interface Props<T extends TimelineBlock = TimelineBlock> {
  blocks: T[];
  startHour?: number;
  endHour?: number;
  pxPerMin?: number;
  onBlockClick?: (b: T) => void;
  onEmptyClick?: (startMin: number) => void;
}

export function DayTimeline<T extends TimelineBlock>({
  blocks,
  startHour = 6,
  endHour = 23,
  pxPerMin = 1.2,
  onBlockClick,
  onEmptyClick,
}: Props<T>) {
  const startMin = startHour * 60;
  const endMin = endHour * 60;
  const totalMin = endMin - startMin;
  const height = totalMin * pxPerMin;

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i),
    [startHour, endHour],
  );

  function handleRailClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!onEmptyClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const min = startMin + Math.round(y / pxPerMin / 15) * 15;
    onEmptyClick(Math.max(startMin, Math.min(endMin - 30, min)));
  }

  return (
    <div className="relative flex gap-3 select-none">
      {/* Hour gutter */}
      <div className="w-12 shrink-0" style={{ height }}>
        {hours.map((h) => (
          <div
            key={h}
            className="absolute text-[10px] uppercase tracking-wide text-muted-foreground"
            style={{ top: (h - startHour) * 60 * pxPerMin - 6 }}
          >
            {h.toString().padStart(2, "0")}:00
          </div>
        ))}
      </div>

      {/* Rail */}
      <div
        className="relative flex-1 cursor-cell rounded-xl border border-border bg-card/40"
        style={{ height }}
        onClick={handleRailClick}
      >
        {/* Hour lines */}
        {hours.map((h) => (
          <div
            key={h}
            className="absolute inset-x-0 border-t border-border/60"
            style={{ top: (h - startHour) * 60 * pxPerMin }}
          />
        ))}
        {/* Half-hour lines */}
        {hours.slice(0, -1).map((h) => (
          <div
            key={`half-${h}`}
            className="absolute inset-x-0 border-t border-dashed border-border/30"
            style={{ top: ((h - startHour) * 60 + 30) * pxPerMin }}
          />
        ))}

        {/* Blocks */}
        {blocks.map((b) => {
          const meta = BLOCK_KIND_META[b.kind];
          const top = Math.max(0, (b.startMin - startMin) * pxPerMin);
          const heightPx = Math.max(18, (b.endMin - b.startMin) * pxPerMin - 2);
          if (b.endMin < startMin || b.startMin > endMin) return null;

          // M2.5: surface the AI's reasoning for AI-source blocks. We stored
          // the LLM's `reason` in notes as "AI: …" at accept time. Extract it
          // here so the timeline can show it as a caption + hover tooltip.
          const aiReason =
            b.source === "AI" && b.notes?.startsWith("AI: ")
              ? b.notes.slice(4).trim()
              : null;
          const tooltip = aiReason
            ? `${b.title}\nWhy: ${aiReason}`
            : b.notes
              ? `${b.title}\n${b.notes}`
              : b.title;

          return (
            <button
              key={b.id}
              type="button"
              title={tooltip}
              onClick={(e) => {
                e.stopPropagation();
                onBlockClick?.(b);
              }}
              className={cn(
                "absolute left-1 right-1 flex flex-col items-start gap-0.5 overflow-hidden rounded-md border border-transparent px-2 py-1 text-left text-xs ring-1 transition hover:border-foreground/20",
                meta.bg,
                meta.ring,
                b.completed && "opacity-50",
              )}
              style={{ top, height: heightPx }}
            >
              <div className="flex w-full items-center gap-1.5">
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.bar)} />
                <span className={cn("flex-1 truncate font-medium", meta.text)}>{b.title}</span>
                {b.locked && <Lock className="h-3 w-3 text-foreground/50" />}
                {b.source === "AI" && <Sparkles className="h-3 w-3 text-foreground/50" />}
                {b.completed && <CheckCircle2 className="h-3 w-3 text-foreground/50" />}
              </div>
              {heightPx > 30 && (
                <div className="text-[10px] text-muted-foreground">
                  {minToHHMM(b.startMin)} – {minToHHMM(b.endMin)}
                </div>
              )}
              {aiReason && heightPx > 56 && (
                <div className="line-clamp-2 text-[10px] italic leading-snug text-foreground/60">
                  {aiReason}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
