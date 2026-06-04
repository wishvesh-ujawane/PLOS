import type { BlockKind, TemplateSlot } from "@/lib/validations/timeBlock";
import type { WorkMode } from "@prisma/client";

/* -------------------------------------------------------------------------- */
/* Defaults — sensible starter templates if user hasn't built their own       */
/* -------------------------------------------------------------------------- */

export const DEFAULT_TEMPLATES: Record<WorkMode, TemplateSlot[]> = {
  WFH: [
    s("morning-ritual",  6 * 60,  7 * 60,      "Morning ritual",   "RITUAL",    false),
    s("exercise",        7 * 60,  7 * 60 + 45, "Workout",          "EXERCISE",  true),
    s("breakfast",       8 * 60,  8 * 60 + 30, "Breakfast",        "MEAL",      true),
    s("deep-am",         9 * 60, 12 * 60,      "Deep work",        "DEEP_WORK", true),
    s("lunch",          12 * 60, 13 * 60,      "Lunch",            "MEAL",      true),
    s("focus-pm",       13 * 60, 15 * 60,      "Focus session",    "DEEP_WORK", true),
    s("admin",          15 * 60, 16 * 60,      "Admin / email",    "ADMIN",     true),
    s("deep-pm",        16 * 60, 18 * 60,      "Wrap-up work",     "DEEP_WORK", true),
    s("break-pm",       18 * 60, 19 * 60,      "Walk / break",     "BREAK",     true),
    s("dinner",         19 * 60, 20 * 60,      "Dinner",           "MEAL",      true),
    s("personal",       20 * 60, 22 * 60,      "Personal time",    "PERSONAL",  true),
    s("evening-ritual", 22 * 60, 22 * 60 + 30, "Evening ritual",   "RITUAL",    false),
  ],
  WFO: [
    s("morning-ritual",  6 * 60,  6 * 60 + 45, "Morning ritual",   "RITUAL",    false),
    s("exercise",        6 * 60 + 45,  7 * 60 + 30, "Workout",     "EXERCISE",  true),
    s("breakfast",       7 * 60 + 30,  8 * 60,      "Breakfast",   "MEAL",      true),
    s("commute-am",      8 * 60,  9 * 60,      "Commute in",       "COMMUTE",   false),
    s("focus-am",        9 * 60, 12 * 60,      "Office focus",     "DEEP_WORK", true),
    s("lunch",          12 * 60, 13 * 60,      "Lunch",            "MEAL",      true),
    s("meetings",       13 * 60, 15 * 60,      "Meetings",         "MEETING",   false),
    s("focus-pm",       15 * 60, 17 * 60,      "Focus session",    "DEEP_WORK", true),
    s("commute-pm",     17 * 60, 18 * 60,      "Commute home",     "COMMUTE",   false),
    s("dinner",         19 * 60, 20 * 60,      "Dinner",           "MEAL",      true),
    s("personal",       20 * 60, 22 * 60,      "Personal time",    "PERSONAL",  true),
    s("evening-ritual", 22 * 60, 22 * 60 + 30, "Evening ritual",   "RITUAL",    false),
  ],
  SATURDAY: [
    s("morning-ritual",  7 * 60,  8 * 60,      "Slow morning",     "RITUAL",    false),
    s("exercise",        8 * 60,  9 * 60 + 30, "Long workout",     "EXERCISE",  true),
    s("brunch",         10 * 60, 11 * 60,      "Brunch",           "MEAL",      true),
    s("learning",       11 * 60, 13 * 60,      "Learning block",   "LEARNING",  true),
    s("personal",       14 * 60, 18 * 60,      "Errands / family", "PERSONAL",  true),
    s("dinner",         19 * 60, 20 * 60,      "Dinner",           "MEAL",      true),
    s("personal-2",     20 * 60, 22 * 60,      "Free time",        "PERSONAL",  true),
  ],
  SUNDAY: [
    s("morning-ritual",  7 * 60,  8 * 60,      "Slow morning",     "RITUAL",    false),
    s("exercise",        8 * 60,  9 * 60,      "Light exercise",   "EXERCISE",  true),
    s("brunch",          9 * 60, 10 * 60,      "Brunch",           "MEAL",      true),
    s("weekly-review",  10 * 60, 11 * 60 + 30, "Weekly review",    "ADMIN",     true),
    s("learning",       12 * 60, 14 * 60,      "Learning block",   "LEARNING",  true),
    s("personal",       14 * 60, 18 * 60,      "Family / friends", "PERSONAL",  true),
    s("dinner",         19 * 60, 20 * 60,      "Dinner",           "MEAL",      true),
    s("plan-week",      20 * 60, 21 * 60,      "Plan the week",    "ADMIN",     true),
  ],
};

function s(
  id: string,
  startMin: number,
  endMin: number,
  title: string,
  kind: BlockKind,
  flex: boolean,
): TemplateSlot {
  return { id, startMin, endMin, title, kind, flex };
}

/* -------------------------------------------------------------------------- */
/* WorkMode auto-derivation from weekday                                       */
/* -------------------------------------------------------------------------- */

/** Local weekday → WorkMode, using user's preferred weekday mode (WFH/WFO). */
export function autoWorkMode(date: Date, weekdayDefault: WorkMode): WorkMode {
  const day = date.getDay(); // 0=Sun, 6=Sat
  if (day === 0) return "SUNDAY";
  if (day === 6) return "SATURDAY";
  return weekdayDefault === "WFO" ? "WFO" : "WFH";
}

/* -------------------------------------------------------------------------- */
/* Re-plan algorithm                                                           */
/* -------------------------------------------------------------------------- */

export interface BlockLike {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  flex: boolean;
  locked: boolean;
}

export interface ReplanResult<T extends BlockLike> {
  kept: T[];                       // unchanged
  shifted: Array<T & { newStart: number; newEnd: number }>;
  dropped: T[];                    // didn't fit anywhere
  busyBlock: { startMin: number; endMin: number };
}

const DAY_END = 24 * 60;

/**
 * Insert a busy window into a day plan and shift flex blocks around it.
 * Algorithm:
 *  1. Blocks fully before busy stay.
 *  2. Blocks fully after busy stay.
 *  3. Locked/non-flex blocks that overlap busy are kept (the user must resolve).
 *  4. Flex blocks that overlap busy are shifted into the first available gap
 *     after the busy window. If no room before DAY_END, they're dropped.
 */
export function replanDay<T extends BlockLike>(
  blocks: T[],
  busy: { startMin: number; endMin: number },
): ReplanResult<T> {
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
  const kept: T[] = [];
  const shifted: Array<T & { newStart: number; newEnd: number }> = [];
  const dropped: T[] = [];
  const toShift: T[] = [];

  for (const b of sorted) {
    const overlaps = b.startMin < busy.endMin && b.endMin > busy.startMin;
    if (!overlaps) {
      kept.push(b);
    } else if (b.locked || !b.flex) {
      // Conflict the user must resolve — keep as is, surfaced in UI.
      kept.push(b);
    } else {
      toShift.push(b);
    }
  }

  // Build occupied set = kept blocks + busy window, for gap finding.
  const occupied: Array<{ start: number; end: number }> = [
    ...kept.map((k) => ({ start: k.startMin, end: k.endMin })),
    { start: busy.startMin, end: busy.endMin },
  ].sort((a, b) => a.start - b.start);

  function findGap(after: number, durationMin: number): number | null {
    let cursor = after;
    for (const o of occupied) {
      if (o.end <= cursor) continue;
      if (o.start - cursor >= durationMin) return cursor;
      cursor = Math.max(cursor, o.end);
    }
    return cursor + durationMin <= DAY_END ? cursor : null;
  }

  for (const b of toShift) {
    const dur = b.endMin - b.startMin;
    const newStart = findGap(busy.endMin, dur);
    if (newStart === null) {
      dropped.push(b);
    } else {
      const newEnd = newStart + dur;
      shifted.push({ ...b, newStart, newEnd });
      occupied.push({ start: newStart, end: newEnd });
      occupied.sort((a, b) => a.start - b.start);
    }
  }

  return { kept, shifted, dropped, busyBlock: busy };
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

export function minToHHMM(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
}

export function hhmmToMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
