import "server-only";
import type { BlockKind, WorkMode } from "@/generated/prisma/client";
import type { RoutineInput, RoutineSlot } from "@/lib/validations/onboarding";

/**
 * Onboarding step 4 "Routine" → day templates (PRD FR-ONB-01, FR-PLN-01..02).
 * Pure. Weekday templates (WFH, WFO) get a skeleton from the owner's hours:
 * morning ritual at wake-up, work hours (with commutes on office days), the
 * side-project slot and an evening ritual before quiet hours. The template's
 * routine blocks (rituals, work, meetings, commutes, admin) are replaced;
 * its other blocks (meals, workouts, breaks, personal time…) stay unless they
 * overlap the new skeleton or fall outside the waking day (before wake-up or
 * into quiet hours). Weekend templates change only when a weekend
 * side-project slot is given.
 */
export interface RoutineBlock {
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
}

export interface ExistingBlock {
  id: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
}

export interface ModeChange {
  workMode: WorkMode;
  keepIds: string[];
  create: RoutineBlock[];
}

const MORNING_MIN = 45;
const COMMUTE_MIN = 45;
const EVENING_MIN = 30;
const REPLACED: ReadonlySet<BlockKind> = new Set([
  "RITUAL",
  "DEEP_WORK",
  "MEETING",
  "COMMUTE",
  "ADMIN",
]);

const overlaps = (
  a: { startMin: number; endMin: number },
  b: { startMin: number; endMin: number },
) => a.startMin < b.endMin && b.startMin < a.endMin;

const sideProject = (slot: RoutineSlot): RoutineBlock => ({
  ...slot,
  title: "Side project",
  kind: "DEEP_WORK",
  movable: true,
});

export function weekdaySkeleton(r: RoutineInput, mode: "WFH" | "WFO"): RoutineBlock[] {
  const blocks: RoutineBlock[] = [];
  const morningEnd = Math.min(r.wakeMin + MORNING_MIN, r.workStartMin);
  blocks.push({
    startMin: r.wakeMin,
    endMin: morningEnd,
    title: "Morning ritual",
    kind: "RITUAL",
    movable: false,
  });
  if (mode === "WFO" && r.workStartMin - COMMUTE_MIN >= morningEnd) {
    blocks.push({
      startMin: r.workStartMin - COMMUTE_MIN,
      endMin: r.workStartMin,
      title: "Commute in",
      kind: "COMMUTE",
      movable: false,
    });
  }
  blocks.push({
    startMin: r.workStartMin,
    endMin: r.workEndMin,
    title: mode === "WFO" ? "Office hours" : "Work",
    kind: "DEEP_WORK",
    movable: true,
  });
  let dayEnd = r.workEndMin;
  if (mode === "WFO" && r.workEndMin + COMMUTE_MIN <= 1440) {
    blocks.push({
      startMin: r.workEndMin,
      endMin: r.workEndMin + COMMUTE_MIN,
      title: "Commute home",
      kind: "COMMUTE",
      movable: false,
    });
    dayEnd = r.workEndMin + COMMUTE_MIN;
  }
  if (r.sideProjectWeekday) blocks.push(sideProject(r.sideProjectWeekday));
  // Quiet hours that start after midnight have no evening ritual in the template.
  const eveningStart = r.quietStartMin - EVENING_MIN;
  if (eveningStart >= dayEnd && !blocks.some((b) => b.endMin > eveningStart)) {
    blocks.push({
      startMin: eveningStart,
      endMin: r.quietStartMin,
      title: "Evening ritual",
      kind: "RITUAL",
      movable: false,
    });
  }
  return blocks.sort((a, b) => a.startMin - b.startMin);
}

/** The first problem with the routine as field → message, or null. */
export function routineProblem(r: RoutineInput): Record<string, string> | null {
  if (!r.sideProjectWeekday) return null;
  const busy = weekdaySkeleton({ ...r, sideProjectWeekday: null }, "WFO");
  return busy.some((b) => overlaps(b, r.sideProjectWeekday!))
    ? { sideProjectWeekday: "The side-project slot overlaps your morning, commute or work hours." }
    : null;
}

/**
 * Waking hours: wake-up to the start of quiet hours. Quiet hours that start
 * after midnight (or at wake-up) leave the evening open until midnight.
 */
function wakingDay(r: RoutineInput) {
  return { startMin: r.wakeMin, endMin: r.quietStartMin > r.wakeMin ? r.quietStartMin : 1440 };
}

function merge(
  workMode: WorkMode,
  skeleton: RoutineBlock[],
  existing: ExistingBlock[],
  replaceKinds: boolean,
  awake: { startMin: number; endMin: number },
): ModeChange {
  const keepIds = existing
    .filter((b) => !(replaceKinds && REPLACED.has(b.kind)))
    .filter((b) => !skeleton.some((s) => overlaps(s, b)))
    // A starter workout at 6:45 AM makes no sense for someone who wakes at 8.
    .filter((b) => b.startMin >= awake.startMin && b.endMin <= awake.endMin)
    .map((b) => b.id);
  return { workMode, keepIds, create: skeleton };
}

export function routineChanges(
  r: RoutineInput,
  existing: Record<WorkMode, ExistingBlock[]>,
): ModeChange[] {
  const awake = wakingDay(r);
  const changes: ModeChange[] = (["WFH", "WFO"] as const).map((mode) =>
    merge(mode, weekdaySkeleton(r, mode), existing[mode], true, awake),
  );
  if (r.sideProjectWeekend) {
    for (const mode of ["SATURDAY", "SUNDAY"] as const) {
      changes.push(merge(mode, [sideProject(r.sideProjectWeekend)], existing[mode], false, awake));
    }
  }
  return changes;
}
