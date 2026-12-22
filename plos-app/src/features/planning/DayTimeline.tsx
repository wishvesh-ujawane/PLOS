"use client";

import * as React from "react";
import { Lock } from "lucide-react";
import { RoundCheck } from "@/components/ui/list-row";
import { formatMinutes } from "@/lib/dates";
import type { BlockKind } from "@/lib/planning";
import { cn } from "@/lib/utils";
import { KIND_META } from "./kinds";
import {
  LONG_PRESS_MS,
  TIMELINE_END,
  TIMELINE_START,
  assignLanes,
  dragMinutes,
  pressMoved,
  rangeLabel,
} from "./timeline";

/** What the timeline needs from a day block or a routine (template) block. */
export interface TimelineBlock {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  locked: boolean;
  done?: boolean;
  /** Linked task, shown inside its focus block when `containerId` is set. */
  taskId?: string | null;
  containerId?: string | null;
  overlapsWith?: string[];
}

/** A proposed placement under review (dashed, DESIGN §3.5). */
export interface TimelineProposal {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  containerId: string | null;
  selected: boolean;
}

const MIN_HEIGHT_PX = 32;
const px = (minutes: number) => `calc(var(--min-px) * ${minutes})`;

/**
 * Day timeline (DESIGN §8.26): blocks as tall as their duration (15 min = 16 px
 * desktop, 20 px mobile), overlapping blocks side by side with an "Overlap"
 * chip, task blocks listed inside their focus block, a "Now" line, and
 * drag-to-move in 5-minute steps (every move also has a menu alternative). A
 * mouse drags at once; on touch a swipe scrolls and a long press picks a block up.
 */
export function DayTimeline({
  blocks,
  proposals = [],
  label,
  nowMin,
  renderMenu,
  onToggleDone,
  onMove,
}: {
  blocks: readonly TimelineBlock[];
  proposals?: readonly TimelineProposal[];
  /** Accessible name, e.g. "Timeline for Tue, 5 Jan". */
  label: string;
  /** Minutes since midnight when showing today; draws the "Now" line. */
  nowMin?: number;
  renderMenu?: (block: TimelineBlock) => React.ReactNode;
  onToggleDone?: (block: TimelineBlock, done: boolean) => void;
  onMove?: (block: TimelineBlock, startMin: number, endMin: number) => void;
}) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const columnRef = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{ id: string; deltaMin: number } | null>(null);
  const dragStart = React.useRef<{ y: number; pxPerMin: number } | null>(null);
  /** A finger resting on a block, not yet a drag. */
  const press = React.useRef<{ x: number; y: number; timer: number } | null>(null);

  const top = blocks.filter((b) => !b.containerId);
  const inside = (id: string) =>
    blocks.filter((b) => b.containerId === id).sort((a, b) => a.startMin - b.startMin);
  const loose = proposals.filter((p) => !p.containerId);
  // The day starts at its first block; 6:00 AM only for an empty day.
  const starts = [...top.map((b) => b.startMin), ...loose.map((p) => p.startMin)];
  const start = starts.length > 0 ? Math.min(...starts) : TIMELINE_START;
  const startHour = Math.floor(start / 60) * 60;
  const span = TIMELINE_END - startHour;
  const lanes = assignLanes(top);

  // Scroll to the current time (or the first block) when the timeline opens.
  const anchor = nowMin ?? top[0]?.startMin ?? startHour;
  React.useEffect(() => {
    const el = scrollRef.current;
    const col = columnRef.current;
    if (!el || !col) return;
    const ratio = col.offsetHeight / span;
    el.scrollTop = Math.max(0, (anchor - startHour - 60) * ratio);
    // Only on open and when the day's start moves, not on every edit.
  }, [label, startHour]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once a block is picked up, the finger moves it instead of scrolling. The browser only
  // allows that from a non-passive listener, which React can't attach.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const holdScroll = (e: TouchEvent) => {
      if (dragStart.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", holdScroll, { passive: false });
    return () => {
      el.removeEventListener("touchmove", holdScroll);
      if (press.current) window.clearTimeout(press.current.timer);
    };
  }, []);

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }
  function startDrag(e: React.PointerEvent, block: TimelineBlock) {
    if (!onMove || block.locked || e.button !== 0) return;
    const target = e.target as HTMLElement;
    // React bubbles events from portals (menus, dialogs) through this item; ignore them.
    if (!e.currentTarget.contains(target)) return;
    if (target.closest("button, a, input, label")) return;
    const col = columnRef.current;
    if (!col) return;
    const { currentTarget: item, pointerId, clientX: x, clientY: y } = e;
    const pickUp = () => {
      press.current = null;
      item.setPointerCapture(pointerId);
      dragStart.current = { y, pxPerMin: col.offsetHeight / span };
      setDrag({ id: block.id, deltaMin: 0 });
    };
    if (e.pointerType === "mouse") return pickUp();
    cancelPress();
    press.current = { x, y, timer: window.setTimeout(pickUp, LONG_PRESS_MS) };
  }
  function moveDrag(e: React.PointerEvent, block: TimelineBlock) {
    if (press.current && pressMoved(press.current, { x: e.clientX, y: e.clientY })) cancelPress();
    if (!dragStart.current || drag?.id !== block.id) return;
    const { y, pxPerMin } = dragStart.current;
    const deltaMin = dragMinutes(e.clientY - y, pxPerMin, block);
    if (deltaMin !== drag.deltaMin) setDrag({ id: block.id, deltaMin });
  }
  /** The browser took the gesture over (a scroll, a system gesture): nothing moves. */
  function cancelDrag() {
    cancelPress();
    dragStart.current = null;
    setDrag(null);
  }
  function endDrag(block: TimelineBlock) {
    const delta = drag?.id === block.id ? drag.deltaMin : 0;
    cancelDrag();
    if (delta !== 0) onMove?.(block, block.startMin + delta, block.endMin + delta);
  }

  const hours: number[] = [];
  for (let h = startHour; h < TIMELINE_END; h += 60) hours.push(h);

  return (
    <div
      ref={scrollRef}
      className="max-h-[75dvh] overflow-y-auto rounded-md [--min-px:1.3333px] tablet:[--min-px:1.0667px]"
    >
      <div className="relative flex" style={{ height: px(span) }}>
        <div aria-hidden="true" className="relative w-16 shrink-0">
          {hours.map((h) => (
            <span
              key={h}
              className="absolute right-2 -translate-y-1/2 text-small tabular text-ink-muted"
              style={{ top: px(h - startHour) }}
            >
              {h === startHour ? "" : formatMinutes(h).replace(":00", "")}
            </span>
          ))}
        </div>
        <div ref={columnRef} className="relative flex-1 border-l border-line">
          {hours.map((h) => (
            <div
              key={h}
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-line/60"
              style={{ top: px(h - startHour) }}
            />
          ))}

          <ol aria-label={label} className="absolute inset-0">
            {top.map((b) => {
              const lane = lanes.get(b.id) ?? { lane: 0, lanes: 1 };
              const meta = KIND_META[b.kind];
              const Icon = meta.icon;
              const overlap = (b.overlapsWith ?? []).length > 0;
              const delta = drag?.id === b.id ? drag.deltaMin : 0;
              const children = inside(b.id);
              const isNow = nowMin !== undefined && b.startMin <= nowMin && nowMin < b.endMin;
              const childProposals = proposals.filter((p) => p.containerId === b.id);
              return (
                <li
                  key={b.id}
                  onPointerDown={(e) => startDrag(e, b)}
                  onPointerMove={(e) => moveDrag(e, b)}
                  onPointerUp={() => endDrag(b)}
                  onPointerCancel={cancelDrag}
                  // A long press picks the block up; it doesn't open the browser's menu.
                  onContextMenu={(e) => {
                    const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
                    if (touch || press.current || dragStart.current) e.preventDefault();
                  }}
                  className={cn(
                    "absolute animate-[plos-fade-in_400ms_var(--ease-enter)] overflow-hidden rounded-md border p-1.5 pl-2.5 text-ink transition-[border-color,box-shadow] duration-200 hover:border-accent-line hover:shadow-[var(--shadow-lift)]",
                    meta.focus ? "border-accent-line bg-accent-soft" : "border-line bg-surface",
                    isNow &&
                      "border-accent shadow-[0_0_0_1px_var(--accent),0_0_24px_-10px_var(--accent)]",
                    b.done && !isNow && "opacity-75",
                    overlap && "outline-2 outline-attention",
                    onMove && !b.locked && "cursor-grab touch-manipulation select-none",
                    drag?.id === b.id &&
                      "z-10 cursor-grabbing border-accent opacity-90 shadow-[var(--shadow-lift)]",
                  )}
                  style={{
                    top: px(b.startMin + delta - startHour),
                    height: `max(${MIN_HEIGHT_PX}px, ${px(b.endMin - b.startMin)})`,
                    left: `calc(${(lane.lane / lane.lanes) * 100}% + 4px)`,
                    width: `calc(${100 / lane.lanes}% - 8px)`,
                  }}
                >
                  <div className="flex items-start gap-1">
                    {onToggleDone ? (
                      <div className="-m-2.5 shrink-0">
                        <RoundCheck
                          checked={!!b.done}
                          onChange={(done) => onToggleDone(b, done)}
                          label={`Mark '${b.title}' ${b.done ? "not done" : "done"}`}
                        />
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "flex items-center gap-1 truncate text-body font-semibold",
                          b.done && "text-ink-muted line-through",
                        )}
                      >
                        <Icon
                          aria-hidden="true"
                          className={cn(
                            "size-3.5 shrink-0",
                            meta.focus ? "text-accent" : "text-ink-muted",
                          )}
                        />
                        <span className="truncate">{b.title}</span>
                        {isNow ? (
                          <span className="ml-1 shrink-0 rounded-sm bg-accent px-1.5 text-eyebrow font-semibold text-on-accent">
                            Now
                          </span>
                        ) : null}
                        {b.locked ? (
                          <Lock aria-label="Locked" className="size-3.5 shrink-0 text-ink-muted" />
                        ) : null}
                      </p>
                      <p className="truncate text-small tabular text-ink-muted">
                        {rangeLabel(b.startMin + delta, b.endMin + delta)}
                        {overlap ? (
                          <span className="ml-1.5 rounded-sm bg-attention-soft px-1 font-semibold text-attention">
                            Overlap
                          </span>
                        ) : null}
                      </p>
                      {children.length + childProposals.length > 0 ? (
                        <ul aria-label={`Tasks in '${b.title}'`} className="mt-1 space-y-0.5">
                          {children.map((c) => (
                            <li key={c.id} className="flex items-center gap-1 text-small">
                              {onToggleDone ? (
                                <div className="-my-3 -ml-3 shrink-0 scale-75">
                                  <RoundCheck
                                    checked={!!c.done}
                                    onChange={(done) => onToggleDone(c, done)}
                                    label={`Mark '${c.title}' ${c.done ? "not done" : "done"}`}
                                  />
                                </div>
                              ) : null}
                              <span className="tabular text-ink-muted">
                                {formatMinutes(c.startMin)}
                              </span>
                              <span
                                className={cn("truncate", c.done && "line-through text-ink-muted")}
                              >
                                {c.title}
                              </span>
                              {(c.overlapsWith ?? []).length > 0 ? (
                                <span className="rounded-sm bg-attention-soft px-1 font-semibold text-attention">
                                  Overlap
                                </span>
                              ) : null}
                              {renderMenu ? <span className="ml-auto">{renderMenu(c)}</span> : null}
                            </li>
                          ))}
                          {childProposals.map((p) => (
                            <li
                              key={p.id}
                              className={cn(
                                "flex items-center gap-1 rounded-sm border border-dashed px-1 text-small",
                                p.selected
                                  ? "border-accent"
                                  : "border-line text-ink-muted line-through",
                              )}
                            >
                              <span className="tabular">{formatMinutes(p.startMin)}</span>
                              <span className="truncate">{p.title}</span>
                              <span className="sr-only">(proposed)</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                    {renderMenu ? <div className="-m-1 shrink-0">{renderMenu(b)}</div> : null}
                  </div>
                </li>
              );
            })}
            {loose.map((p) => (
              <li
                key={p.id}
                className={cn(
                  "absolute inset-x-1 overflow-hidden rounded-sm border-2 border-dashed p-1.5 text-small",
                  p.selected
                    ? "border-accent bg-accent-soft"
                    : "border-line bg-surface text-ink-muted line-through",
                )}
                style={{
                  top: px(p.startMin - startHour),
                  height: `max(${MIN_HEIGHT_PX}px, ${px(p.endMin - p.startMin)})`,
                }}
              >
                <span className="font-semibold">{p.title}</span>{" "}
                <span className="tabular text-ink-muted">{rangeLabel(p.startMin, p.endMin)}</span>
                <span className="sr-only"> (proposed)</span>
              </li>
            ))}
          </ol>

          {nowMin !== undefined && nowMin >= startHour && nowMin <= TIMELINE_END ? (
            <div
              className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-accent shadow-[0_0_8px_var(--accent)]"
              style={{ top: px(nowMin - startHour) }}
            >
              <span
                aria-hidden="true"
                className="absolute -left-1 -top-1 size-2.5 animate-[plos-ping_1.8s_var(--ease-enter)_infinite] rounded-full bg-accent"
              />
              <span
                aria-hidden="true"
                className="absolute -left-1 -top-1 size-2.5 rounded-full bg-accent"
              />
              <span className="sr-only">Now, {formatMinutes(nowMin)}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
