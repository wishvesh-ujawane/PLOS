import { formatMinutes } from "@/lib/dates";
import { DAY_MINUTES, SLOT_STEP, nowAndNext as nowAndNextOf } from "@/lib/planning";

/** Layout and time helpers for the day timeline (DESIGN §8.26). Pure. */
export const TIMELINE_START = 6 * 60;
export const TIMELINE_END = 24 * 60;

export interface Span {
  id: string;
  startMin: number;
  endMin: number;
}

/**
 * Side-by-side lanes for overlapping blocks: each block gets a lane and the
 * number of lanes in its overlap group, so the group splits the width.
 */
export function assignLanes(spans: readonly Span[]): Map<string, { lane: number; lanes: number }> {
  const sorted = [...spans].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const out = new Map<string, { lane: number; lanes: number }>();
  let group: Array<{ id: string; lane: number }> = [];
  let groupEnd = -1;
  let laneEnds: number[] = [];
  const close = () => {
    const lanes = laneEnds.length;
    for (const g of group) out.set(g.id, { lane: g.lane, lanes });
    group = [];
    laneEnds = [];
  };
  for (const s of sorted) {
    if (s.startMin >= groupEnd) close();
    let lane = laneEnds.findIndex((end) => end <= s.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(s.endMin);
    } else laneEnds[lane] = s.endMin;
    group.push({ id: s.id, lane });
    groupEnd = Math.max(groupEnd, s.endMin);
  }
  close();
  return out;
}

/** "9:00 AM – 12:00 PM"; midnight at the end reads "12:00 AM". */
export function rangeLabel(startMin: number, endMin: number): string {
  return `${formatMinutes(startMin)} – ${formatMinutes(endMin)}`;
}

/** `HH:MM` for a time input; the end of the day (1440) shows as 00:00. */
export function toTimeInput(minutes: number): string {
  const m = minutes % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Minutes from a time input; an end time of 00:00 means midnight (1440). */
export function fromTimeInput(value: string, asEnd = false): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return asEnd && minutes === 0 ? 1440 : minutes;
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Touch: hold a block this long before it can be dragged, so a swipe still scrolls (DESIGN §8.26). */
export const LONG_PRESS_MS = 350;
const PRESS_TOLERANCE_PX = 8;

/** Whether a finger moved too far while holding: it's a scroll, not a long press. */
export function pressMoved(from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > PRESS_TOLERANCE_PX;
}

/** Minutes a drag moves a block: whole steps, never past either end of the day. */
export function dragMinutes(
  movedPx: number,
  pxPerMin: number,
  block: { startMin: number; endMin: number },
): number {
  const minutes = Math.round(movedPx / pxPerMin / SLOT_STEP) * SLOT_STEP;
  return Math.max(-block.startMin, Math.min(DAY_MINUTES - block.endMin, minutes));
}

export { nowAndNext } from "@/lib/planning";

export type RailState = "past" | "now" | "future";

interface RailBlock extends Span {
  containerId: string | null;
  done: boolean;
}

/**
 * The Board's day rail (DESIGN §8.26): top-level blocks in time order with the
 * tasks inside them, where each sits against `nowMin` (`null` when the day
 * isn't today), the "Next" block, and the row the "Now" line goes before when
 * now falls between blocks (`rows.length` = after the last; `null` = no line).
 */
export function dayRail<T extends RailBlock>(blocks: readonly T[], nowMin: number | null) {
  const byTime = (a: T, b: T) => a.startMin - b.startMin || a.endMin - b.endMin;
  const rows = blocks
    .filter((b) => !b.containerId)
    .sort(byTime)
    .map((block) => ({
      block,
      state: (nowMin === null || block.startMin > nowMin
        ? "future"
        : block.endMin <= nowMin
          ? "past"
          : "now") as RailState,
      tasks: blocks.filter((b) => b.containerId === block.id).sort(byTime),
    }));
  if (nowMin === null) return { rows, nextId: null, lineAt: null };
  const nextId = nowAndNextOf(blocks, nowMin).next?.id ?? null;
  let lineAt: number | null = null;
  if (!rows.some((r) => r.state === "now")) {
    const i = rows.findIndex((r) => r.block.startMin > nowMin);
    lineAt = i === -1 ? rows.length : i;
  }
  return { rows, nextId, lineAt };
}
