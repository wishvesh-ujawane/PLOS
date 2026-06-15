/**
 * Merge a user's template slots with the per-date TimeBlock overrides so
 * the planner always renders a populated day without forcing the user to
 * "Apply template" each morning. (ADL #33 — template-as-source.)
 *
 * Algorithm
 * ─────────
 *  1. Start with the template slots for the day's WorkMode, tagged with a
 *     synthetic id `tpl:<slot.id>` and source `TEMPLATE`.
 *  2. Walk every persisted TimeBlock row for the date. A row whose
 *     [startMin, endMin) range overlaps a template slot REPLACES that
 *     slot (the override always wins). Rows without an overlap are simply
 *     appended as additional blocks.
 *  3. Sort by startMin so the consumer can iterate in chronological order.
 *
 * This function is pure — no DB calls, no I/O. The route handler is
 * responsible for loading the template + rows and passing them in.
 */
import type { BlockKind, BlockSource, TemplateSlot } from "@/lib/validations/timeBlock";

export interface DbBlockLike {
  id: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  color: string | null;
  notes: string | null;
  flex: boolean;
  locked: boolean;
  completed: boolean;
  source: BlockSource;
  projectId: string | null;
  taskId: string | null;
  habitId: string | null;
  templateSlotId: string | null;
}

export interface MergedBlock {
  /** `tpl:<slotId>` for template-derived blocks, otherwise the TimeBlock id. */
  id: string;
  /** Stable origin id — present for both template-derived and override blocks. */
  templateSlotId: string | null;
  /** When false this block is read-only (it doesn't exist as a row yet). */
  persistent: boolean;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  color: string | null;
  notes: string | null;
  flex: boolean;
  locked: boolean;
  completed: boolean;
  source: BlockSource;
  projectId: string | null;
  taskId: string | null;
  habitId: string | null;
}

function overlaps(
  a: { startMin: number; endMin: number },
  b: { startMin: number; endMin: number },
): boolean {
  return a.startMin < b.endMin && a.endMin > b.startMin;
}

export function mergeDay(
  slots: TemplateSlot[],
  rows: DbBlockLike[],
): MergedBlock[] {
  const out: MergedBlock[] = [];

  for (const slot of slots) {
    const eclipsed = rows.some((r) => overlaps(slot, r));
    if (eclipsed) continue;
    out.push({
      id: `tpl:${slot.id}`,
      templateSlotId: slot.id,
      persistent: false,
      startMin: slot.startMin,
      endMin: slot.endMin,
      title: slot.title,
      kind: slot.kind,
      color: slot.color ?? null,
      notes: slot.notes ?? null,
      flex: slot.flex,
      locked: false,
      completed: false,
      source: "TEMPLATE",
      projectId: slot.projectId ?? null,
      taskId: null,
      habitId: slot.habitId ?? null,
    });
  }

  for (const r of rows) {
    out.push({
      id: r.id,
      templateSlotId: r.templateSlotId,
      persistent: true,
      startMin: r.startMin,
      endMin: r.endMin,
      title: r.title,
      kind: r.kind,
      color: r.color,
      notes: r.notes,
      flex: r.flex,
      locked: r.locked,
      completed: r.completed,
      source: r.source,
      projectId: r.projectId,
      taskId: r.taskId,
      habitId: r.habitId,
    });
  }

  out.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  return out;
}

/**
 * Given an array already sorted by startMin, return the index of the block
 * whose [startMin, endMin) window contains `nowMin`. Returns -1 if no block
 * is currently active.
 */
export function findActiveIndex(blocks: MergedBlock[], nowMin: number): number {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (nowMin >= b.startMin && nowMin < b.endMin) return i;
  }
  return -1;
}
