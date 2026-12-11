import { CONTAINER_KINDS, validRange, type BlockKind } from "@/lib/planning";
import { formatMinutes } from "@/lib/dates";

/**
 * Routine suggestions (R2a, PRD FR-PLN-11). Pure: whether one proposed change
 * to a work mode's template fits the routine as it is. The AI may add a block
 * or move a movable one, never delete. A new block may sit inside a focus
 * block (deep work, learning, admin, flex), like a task in the day plan
 * (FR-PLN-06); any other shared time is a clash.
 */
export interface RoutineBlockLite {
  id: string;
  title: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
  locked: boolean;
  movable: boolean;
}

export interface RoutineChangeLite {
  op: "add" | "move";
  blockId?: string;
  startMin: number;
  endMin: number;
}

const intersect = (a: RoutineChangeLite, b: RoutineBlockLite) =>
  a.startMin < b.endMin && b.startMin < a.endMin;

const inside = (outer: RoutineBlockLite, inner: RoutineChangeLite) =>
  outer.startMin <= inner.startMin && inner.endMin <= outer.endMin;

/** Plain-words reason the change can't be applied, or null when it fits. */
export function routineChangeProblem(
  blocks: readonly RoutineBlockLite[],
  change: RoutineChangeLite,
): string | null {
  if (!validRange(change.startMin, change.endMin)) {
    return "The block must end after it starts, on the same day.";
  }
  if (change.op === "move") {
    const target = blocks.find((b) => b.id === change.blockId);
    if (!target) return "That routine block no longer exists.";
    if (target.locked || !target.movable) {
      return `'${target.title}' is fixed, so PLOS can't move it.`;
    }
  }
  const clash = blocks.find(
    (b) =>
      b.id !== change.blockId &&
      intersect(change, b) &&
      !(CONTAINER_KINDS.includes(b.kind) && inside(b, change)),
  );
  return clash
    ? `It would overlap '${clash.title}' (${formatMinutes(clash.startMin)}–${formatMinutes(clash.endMin)}).`
    : null;
}

/** "HH:MM" → minutes from midnight ("24:00" is the end of the day), or null when it isn't a time. */
export function clockToMinutes(value: string): number | null {
  if (value.trim() === "24:00") return 1440;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export interface ProposedRoutineChange extends RoutineChangeLite {
  workMode: string;
  title: string;
  kind: BlockKind;
}

/**
 * Keeps the proposed changes that fit, checking each against the routine with
 * the earlier accepted ones already applied, so two suggestions can't clash.
 */
export function acceptRoutineChanges<C extends ProposedRoutineChange>(
  blocksByMode: ReadonlyMap<string, readonly RoutineBlockLite[]>,
  changes: readonly C[],
  limit: number,
): C[] {
  const state = new Map([...blocksByMode].map(([mode, blocks]) => [mode, [...blocks]]));
  const accepted: C[] = [];
  for (const change of changes) {
    if (accepted.length >= limit) break;
    const blocks = state.get(change.workMode) ?? [];
    if (routineChangeProblem(blocks, change)) continue;
    if (change.op === "move") {
      const i = blocks.findIndex((b) => b.id === change.blockId);
      blocks[i] = { ...blocks[i]!, startMin: change.startMin, endMin: change.endMin };
    } else {
      blocks.push({
        id: `new-${accepted.length}`,
        title: change.title,
        startMin: change.startMin,
        endMin: change.endMin,
        kind: change.kind,
        locked: false,
        movable: true,
      });
    }
    state.set(change.workMode, blocks);
    accepted.push(change);
  }
  return accepted;
}
