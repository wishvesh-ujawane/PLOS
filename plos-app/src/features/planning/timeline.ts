import { formatMinutes } from "@/lib/dates";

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

interface NowBlock extends Span {
  containerId: string | null;
  done: boolean;
}

/** The block happening now and the next one after it (FR-PLN-07). Tasks inside focus blocks don't count. */
export function nowAndNext<T extends NowBlock>(blocks: readonly T[], nowMin: number) {
  const top = blocks
    .filter((b) => !b.containerId && !b.done)
    .sort((a, b) => a.startMin - b.startMin);
  const now = top.find((b) => b.startMin <= nowMin && nowMin < b.endMin) ?? null;
  const next = top.find((b) => b !== now && b.startMin >= (now?.endMin ?? nowMin)) ?? null;
  return { now, next };
}
