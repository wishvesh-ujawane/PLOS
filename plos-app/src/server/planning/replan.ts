import {
  containerOf,
  DAY_MINUTES,
  findOverlaps,
  SLOT_STEP,
  canMove,
  placementAllowed,
  taskHints,
  taskMinutes,
  validRange,
  type BlockKind,
  type PlanBlock,
} from "@/lib/planning";
import type { FillTask, PlacementChange } from "./rules";

/**
 * AI re-plan validation (FR-PLN-04, FR-PLN-06; IMPLEMENTATION-PLAN 10.7). Pure:
 * the model proposes moves and placements; only the ones that keep the day
 * valid survive. Locked, fixed and finished blocks never move; nothing is put
 * before `fromMin` or outside the owner's waking hours; nothing may overlap (a
 * task inside a focus block is fine); placements follow `placementAllowed`.
 */
export const MAX_REPLAN_CHANGES = 12;

export interface ReplanBlock extends PlanBlock {
  title: string;
}

export interface AiReplanChange {
  type: "move" | "place";
  blockId?: string | undefined;
  taskId?: string | undefined;
  /** "HH:MM", 24-hour, IST. */
  start: string;
  end: string;
  reason: string;
}

export interface MoveChange {
  type: "move";
  changeId: string;
  blockId: string;
  title: string;
  kind: BlockKind;
  fromStart: number;
  fromEnd: number;
  startMin: number;
  endMin: number;
  reason: string;
}

export type ReplanChange = (PlacementChange & { type: "place" }) | MoveChange;

/** "09:30" → 570, rounded to the 5-minute grid; null when it isn't a time of day. */
export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  if (Number(m[2]) > 59 || minutes > DAY_MINUTES) return null;
  return Math.round(minutes / SLOT_STEP) * SLOT_STEP;
}

export function validateReplan(
  blocks: readonly ReplanBlock[],
  tasks: readonly FillTask[],
  proposed: readonly AiReplanChange[],
  options: { fromMin: number; awake?: { startMin: number; endMin: number } },
): ReplanChange[] {
  const plan: PlanBlock[] = blocks.map((b) => ({ ...b }));
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const moved = new Set<string>();
  const placed = new Set<string>();
  const out: ReplanChange[] = [];
  const awake = options.awake ?? { startMin: 0, endMin: DAY_MINUTES };
  const whileAwake = (start: number, end: number) => start >= awake.startMin && end <= awake.endMin;

  // Moves first, so placements see the day as it will be.
  const ordered = [...proposed].sort(
    (a, b) => Number(a.type === "place") - Number(b.type === "place"),
  );
  for (const change of ordered) {
    if (out.length >= MAX_REPLAN_CHANGES) break;
    const startMin = parseClock(change.start);
    const endMin = parseClock(change.end);
    if (startMin === null || startMin < options.fromMin) continue;

    if (change.type === "move") {
      if (endMin === null || !validRange(startMin, endMin) || !whileAwake(startMin, endMin))
        continue;
      const block = change.blockId ? byId.get(change.blockId) : undefined;
      if (!block || moved.has(block.id) || block.done || !canMove(block, "ai")) continue;
      if (block.startMin < options.fromMin) continue; // Already started: leave it.
      if (block.startMin === startMin && block.endMin === endMin) continue;
      const index = plan.findIndex((p) => p.id === block.id);
      const before = plan[index];
      if (!before) continue;
      plan[index] = { ...before, startMin, endMin };
      if (findOverlaps(plan).has(block.id)) {
        plan[index] = before;
        continue;
      }
      moved.add(block.id);
      out.push({
        type: "move",
        changeId: `m${out.length + 1}`,
        blockId: block.id,
        title: block.title,
        kind: block.kind,
        fromStart: block.startMin,
        fromEnd: block.endMin,
        startMin,
        endMin,
        reason: change.reason,
      });
      continue;
    }

    const task = change.taskId ? taskById.get(change.taskId) : undefined;
    if (!task || placed.has(task.id)) continue;
    // The task keeps its own length; the model only chooses where it starts.
    const end = startMin + taskMinutes(task.minutes);
    // A workout may sit in the Exercise block (same kind); otherwise it's a free-time block.
    const hints = taskHints(task.title, task.pillarKey ?? null);
    const ownKind = hints.kind ?? "FLEX";
    const probe: PlanBlock = {
      id: `__task_${task.id}`,
      startMin,
      endMin: end,
      kind: ownKind,
      movable: true,
      locked: false,
      done: false,
      taskId: task.id,
    };
    if (!validRange(startMin, end) || !whileAwake(startMin, end)) continue;
    if (findOverlaps([...plan, probe]).has(probe.id)) continue;
    const containerId = containerOf(probe, plan);
    const containerKind = containerId ? (byId.get(containerId)?.kind ?? null) : null;
    // The same rules as the rule-based fill: part of the day, personal tasks out of work time.
    if (!placementAllowed(hints, containerKind, startMin, end)) continue;
    const kind = containerKind ?? ownKind;
    plan.push({ ...probe, kind });
    placed.add(task.id);
    out.push({
      type: "place",
      changeId: `p${out.length + 1}`,
      taskId: task.id,
      title: task.title,
      startMin,
      endMin: end,
      kind,
      containerId,
      reason: change.reason,
    });
  }
  return out;
}
