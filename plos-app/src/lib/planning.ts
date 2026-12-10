import { diffDays, weekStart } from "./dates";

/**
 * Time-blocked day rules shared by the server and the timeline UI
 * (PRD §7.20, FR-PLN-01..10). Times are minutes from IST midnight (FR-PLN-08).
 * Client-safe: no database or server imports.
 */
export const DAY_MINUTES = 1440;
export const SLOT_STEP = 5;
/** Length given to a task with no estimate when it's placed (owner decision, 8 Dec 2026). */
export const DEFAULT_TASK_MINUTES = 5;
/** "Fill" uses the template's span; with no blocks it falls back to 6:00 AM–10:00 PM. */
export const DEFAULT_WINDOW = { startMin: 6 * 60, endMin: 22 * 60 } as const;

export const WORK_MODES = ["WFH", "WFO", "SATURDAY", "SUNDAY"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const BLOCK_KINDS = [
  "DEEP_WORK",
  "MEETING",
  "BREAK",
  "EXERCISE",
  "MEAL",
  "COMMUTE",
  "PERSONAL",
  "RITUAL",
  "ADMIN",
  "LEARNING",
  "SLEEP",
  "FLEX",
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** Focus kinds that can hold task blocks ("container" blocks). */
export const CONTAINER_KINDS: readonly BlockKind[] = ["DEEP_WORK", "LEARNING", "ADMIN", "FLEX"];

export type WeekdayWorkModes = Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", WorkMode>;

export interface PlanBlock {
  id: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
  done: boolean;
  taskId: string | null;
}

/** ISO weekday of a calendar date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  return diffDays(weekStart(date), date) + 1;
}

/** The day's work mode: a per-day override, else the weekday default (FR-PLN-01). */
export function workModeForDate(
  date: string,
  byWeekday: WeekdayWorkModes,
  override: WorkMode | null = null,
): WorkMode {
  return override ?? byWeekday[String(isoWeekday(date)) as keyof WeekdayWorkModes];
}

export function validRange(startMin: number, endMin: number): boolean {
  return (
    Number.isInteger(startMin) &&
    Number.isInteger(endMin) &&
    startMin >= 0 &&
    startMin < endMin &&
    endMin <= DAY_MINUTES
  );
}

export function roundUp(minutes: number, step = SLOT_STEP): number {
  return Math.ceil(minutes / step) * step;
}

/** An unlinked, not-done focus block that task blocks can sit inside. */
export function isContainer(b: PlanBlock): boolean {
  return CONTAINER_KINDS.includes(b.kind) && b.taskId === null && !b.done;
}

/** A task block also fits in an unlinked block of its own kind (a workout in the Exercise block). */
function canHold(c: PlanBlock, task: PlanBlock): boolean {
  return isContainer(c) || (c.kind === task.kind && c.taskId === null && !c.done);
}

const contains = (outer: PlanBlock, inner: { startMin: number; endMin: number }) =>
  outer.startMin <= inner.startMin && inner.endMin <= outer.endMin;

/** The smallest container fully holding this task block, if any. */
export function containerOf(block: PlanBlock, blocks: readonly PlanBlock[]): string | null {
  if (block.taskId === null) return null;
  let best: PlanBlock | null = null;
  for (const c of blocks) {
    if (c.id === block.id || !canHold(c, block) || !contains(c, block)) continue;
    if (!best || c.endMin - c.startMin < best.endMin - best.startMin) best = c;
  }
  return best?.id ?? null;
}

const intersect = (
  a: { startMin: number; endMin: number },
  b: { startMin: number; endMin: number },
) => a.startMin < b.endMin && b.startMin < a.endMin;

/**
 * Overlapping blocks by id (FR-PLN-04). A task block inside a container isn't
 * an overlap with that container; everything else that shares time is.
 */
export function findOverlaps(blocks: readonly PlanBlock[]): Map<string, string[]> {
  const parent = new Map(blocks.map((b) => [b.id, containerOf(b, blocks)]));
  const out = new Map<string, string[]>();
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.startMin >= a.endMin) break;
      if (!intersect(a, b)) continue;
      if (parent.get(a.id) === b.id || parent.get(b.id) === a.id) continue;
      // Two tasks in the same container that overlap each other still clash.
      out.set(a.id, [...(out.get(a.id) ?? []), b.id]);
      out.set(b.id, [...(out.get(b.id) ?? []), a.id]);
    }
  }
  return out;
}

export interface Segment {
  startMin: number;
  endMin: number;
  /** Set when the time is inside a container block; null for an empty gap. */
  containerId: string | null;
}

function subtract(
  range: { startMin: number; endMin: number },
  busy: ReadonlyArray<{ startMin: number; endMin: number }>,
): Array<{ startMin: number; endMin: number }> {
  let parts = [{ ...range }];
  for (const b of busy) {
    parts = parts.flatMap((p) => {
      if (!intersect(p, b)) return [p];
      const left = { startMin: p.startMin, endMin: Math.min(p.endMin, b.startMin) };
      const right = { startMin: Math.max(p.startMin, b.endMin), endMin: p.endMin };
      return [left, right].filter((x) => x.startMin < x.endMin);
    });
  }
  return parts;
}

/**
 * Time a task can go (FR-PLN-06): empty gaps inside the day's window, plus the
 * free parts of container blocks. Nothing before `fromMin` (today: now).
 */
export function freeSegments(blocks: readonly PlanBlock[], fromMin = 0): Segment[] {
  const window =
    blocks.length > 0
      ? {
          startMin: Math.min(...blocks.map((b) => b.startMin)),
          endMin: Math.max(...blocks.map((b) => b.endMin)),
        }
      : { ...DEFAULT_WINDOW };
  const from = roundUp(Math.max(fromMin, 0));
  const clip = (s: { startMin: number; endMin: number }) => ({
    startMin: Math.max(s.startMin, from),
    endMin: s.endMin,
  });

  const containers = blocks.filter(isContainer);
  const others = blocks.filter((b) => !isContainer(b));
  const segments: Segment[] = [];

  for (const gap of subtract(window, blocks)) {
    segments.push({ ...clip(gap), containerId: null });
  }
  for (const c of containers) {
    for (const part of subtract(c, others)) {
      segments.push({ ...clip(part), containerId: c.id });
    }
  }
  return segments
    .map((s) => ({ ...s, startMin: roundUp(s.startMin) }))
    .filter((s) => s.startMin < s.endMin)
    .sort((a, b) => a.startMin - b.startMin || (a.containerId ? 1 : 0) - (b.containerId ? 1 : 0));
}

/** Moving by drag or AI (FR-PLN-04): locked never; AI only when movable. */
export function canMove(b: Pick<PlanBlock, "locked" | "movable">, by: "user" | "ai"): boolean {
  if (b.locked) return false;
  return by === "user" || b.movable;
}

/** Minutes a task takes on the timeline: its estimate (or the default), in 5-minute steps. */
export const taskMinutes = (minutes: number | null) =>
  roundUp(minutes && minutes > 0 ? minutes : DEFAULT_TASK_MINUTES);

// Where a task belongs (FR-PLN-06, FR-PLN-10): what it is and when, from its title and pillar.

export type DayPart = "MORNING" | "AFTERNOON" | "EVENING" | "NIGHT";
export const DAY_PARTS: Record<DayPart, { startMin: number; endMin: number; label: string }> = {
  MORNING: { startMin: 0, endMin: 12 * 60, label: "Morning" },
  AFTERNOON: { startMin: 12 * 60, endMin: 17 * 60, label: "Afternoon" },
  EVENING: { startMin: 17 * 60, endMin: 21 * 60, label: "Evening" },
  NIGHT: { startMin: 21 * 60, endMin: DAY_MINUTES, label: "Night" },
};
const DAY_PART_WORDS: ReadonlyArray<[DayPart, RegExp]> = [
  ["MORNING", /\b(morning|sunrise)\b/i],
  ["AFTERNOON", /\b(afternoon|lunchtime)\b/i],
  ["EVENING", /\b(evening|after work|sunset)\b/i],
  ["NIGHT", /\b(night|tonight|bedtime|before bed)\b/i],
];
const KIND_WORDS: ReadonlyArray<[BlockKind, RegExp]> = [
  [
    "EXERCISE",
    /\b(work ?out|exercise|gym|walk|walking|jog|jogging|yoga|stretch|stretching|cardio|cycling|swim|swimming|push-?ups?|squats?|plank)\b/i,
  ],
  [
    "LEARNING",
    /\b(study|learn|learning|course|certification|exam|trailhead|superbadge|revise|revision|tutorial)\b/i,
  ],
];
/** Pillars whose tasks stay out of work and other focus blocks. */
const PERSONAL_PILLARS: readonly string[] = ["HEALTH", "RELATIONSHIPS", "HOME", "MIND"];

export interface TaskHints {
  /** The block kind the task belongs in (a workout → EXERCISE), or null. */
  kind: BlockKind | null;
  /** The part of the day the title names ("morning walk"), or null. */
  dayPart: DayPart | null;
  /** Kept out of work and other focus blocks: exercise, or a Health/Relationships/Home/Mind task. */
  personal: boolean;
}

export function taskHints(title: string, pillarKey: string | null = null): TaskHints {
  const kind = KIND_WORDS.find(([, re]) => re.test(title))?.[0] ?? null;
  const dayPart = DAY_PART_WORDS.find(([, re]) => re.test(title))?.[0] ?? null;
  const personal =
    kind === "EXERCISE" || (pillarKey !== null && PERSONAL_PILLARS.includes(pillarKey));
  return { kind, dayPart, personal };
}

export interface Slot extends Segment {
  /** Kind of the block the time is inside; null for an empty gap. */
  kind: BlockKind | null;
}

/**
 * Time a task could go: `freeSegments`, plus the free part of unlinked
 * non-focus blocks (an Exercise block), which only a task of that kind may use.
 */
export function taskSlots(blocks: readonly PlanBlock[], fromMin = 0): Slot[] {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const slots: Slot[] = freeSegments(blocks, fromMin).map((s) => ({
    ...s,
    kind: s.containerId ? (byId.get(s.containerId)?.kind ?? null) : null,
  }));
  const from = roundUp(Math.max(fromMin, 0));
  for (const b of blocks) {
    if (b.taskId !== null || b.done || CONTAINER_KINDS.includes(b.kind)) continue;
    const others = blocks.filter((o) => o.id !== b.id && intersect(o, b));
    for (const part of subtract(b, others)) {
      const startMin = roundUp(Math.max(part.startMin, from));
      if (startMin < part.endMin) {
        slots.push({ startMin, endMin: part.endMin, containerId: b.id, kind: b.kind });
      }
    }
  }
  return slots.sort(
    (a, b) => a.startMin - b.startMin || (a.containerId ? 1 : 0) - (b.containerId ? 1 : 0),
  );
}

const KIND_TIME: Partial<Record<BlockKind, string>> = {
  EXERCISE: "exercise",
  LEARNING: "learning",
};

/**
 * Whether a task may sit at this time in this kind of block (null: a free gap):
 * inside the part of the day its title names; a block of its own kind always;
 * otherwise only focus blocks, and for personal tasks only flex time.
 */
export function placementAllowed(
  hints: TaskHints,
  containerKind: BlockKind | null,
  startMin: number,
  endMin: number,
): boolean {
  if (hints.dayPart) {
    const part = DAY_PARTS[hints.dayPart];
    if (startMin < part.startMin || endMin > part.endMin) return false;
  }
  if (containerKind === null || containerKind === hints.kind) return true;
  if (!CONTAINER_KINDS.includes(containerKind)) return false;
  return !hints.personal || containerKind === "FLEX";
}

/**
 * The owner's waking hours for a day: from the day's first block (the morning
 * ritual starts at wake-up) or the end of quiet hours, whichever is later,
 * to the start of quiet hours (midnight when quiet hours start after it).
 */
export function awakeWindow(
  blocks: ReadonlyArray<{ startMin: number }>,
  quiet: { startMin: number; endMin: number },
): { startMin: number; endMin: number } {
  const wraps = quiet.startMin > quiet.endMin; // e.g. 11:30 PM–7:00 AM
  const quietEnd = quiet.startMin !== quiet.endMin ? quiet.endMin : 0;
  const first = blocks.length > 0 ? Math.min(...blocks.map((b) => b.startMin)) : quietEnd;
  return { startMin: Math.max(first, quietEnd), endMin: wraps ? quiet.startMin : DAY_MINUTES };
}

/**
 * The best slot for one task: the earliest block of its own kind (the time
 * you set for exercise), else the earliest free time it may use. A part of
 * the day in the title limits the search to it; personal tasks stay in free
 * gaps or flex time, never in work or other focus blocks. Null when nothing fits.
 */
export function pickSlot(
  slots: readonly Slot[],
  minutes: number,
  hints: TaskHints,
): { startMin: number; slot: Slot; reason: string } | null {
  const part = hints.dayPart ? DAY_PARTS[hints.dayPart] : null;
  const sameKind = (s: Slot) => hints.kind !== null && s.kind === hints.kind;
  // The part of the day is handled by `startIn`, which clips the slot to it.
  const anyTime = { ...hints, dayPart: null };
  const allowed = (s: Slot) => placementAllowed(anyTime, s.kind, s.startMin, s.endMin);
  const startIn = (s: Slot) => {
    const startMin = roundUp(Math.max(s.startMin, part?.startMin ?? 0));
    const endMin = Math.min(s.endMin, part?.endMin ?? DAY_MINUTES);
    return endMin - startMin >= minutes ? startMin : null;
  };
  for (const ownKindOnly of [true, false]) {
    for (const slot of slots) {
      if (!allowed(slot) || (ownKindOnly && !sameKind(slot))) continue;
      const startMin = startIn(slot);
      if (startMin === null) continue;
      const reason = sameKind(slot)
        ? `In your ${KIND_TIME[slot.kind!] ?? "planned"} time`
        : part
          ? `${part.label}, as the task says`
          : hints.personal
            ? "Free time outside work hours"
            : slot.containerId
              ? "Fits in your focus time"
              : "Fits in a free gap";
      return { startMin, slot, reason };
    }
  }
  return null;
}

interface NowBlock {
  startMin: number;
  endMin: number;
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
