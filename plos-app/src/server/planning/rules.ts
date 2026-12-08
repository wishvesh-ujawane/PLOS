import {
  DEFAULT_TASK_MINUTES,
  findOverlaps,
  freeSegments,
  roundUp,
  validRange,
  type BlockKind,
  type PlanBlock,
  type WorkMode,
} from "@/lib/planning";

/**
 * Pure planning rules (PRD §7.20, FR-PLN-02..06, FR-PLN-10). No database:
 * the service loads rows, calls these, and stores the result.
 */
export interface TemplateBlockDraft {
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
}

const b = (
  start: number,
  end: number,
  title: string,
  kind: BlockKind,
  movable = true,
): TemplateBlockDraft => ({ startMin: start, endMin: end, title, kind, movable, locked: false });
const h = (hours: number, minutes = 0) => hours * 60 + minutes;

/** Starter routine per work mode (v1 defaults), copied once when a mode has no blocks. */
export const STARTER_TEMPLATES: Record<WorkMode, TemplateBlockDraft[]> = {
  WFH: [
    b(h(6), h(7), "Morning ritual", "RITUAL", false),
    b(h(7), h(7, 45), "Workout", "EXERCISE"),
    b(h(8), h(8, 30), "Breakfast", "MEAL"),
    b(h(9), h(12), "Deep work", "DEEP_WORK"),
    b(h(12), h(13), "Lunch", "MEAL"),
    b(h(13), h(15), "Focus session", "DEEP_WORK"),
    b(h(15), h(16), "Admin and email", "ADMIN"),
    b(h(16), h(18), "Wrap-up work", "DEEP_WORK"),
    b(h(18), h(19), "Walk or break", "BREAK"),
    b(h(19), h(20), "Dinner", "MEAL"),
    b(h(20), h(22), "Personal time", "PERSONAL"),
    b(h(22), h(22, 30), "Evening ritual", "RITUAL", false),
  ],
  WFO: [
    b(h(6), h(6, 45), "Morning ritual", "RITUAL", false),
    b(h(6, 45), h(7, 30), "Workout", "EXERCISE"),
    b(h(7, 30), h(8), "Breakfast", "MEAL"),
    b(h(8), h(9), "Commute in", "COMMUTE", false),
    b(h(9), h(12), "Office focus", "DEEP_WORK"),
    b(h(12), h(13), "Lunch", "MEAL"),
    b(h(13), h(15), "Meetings", "MEETING", false),
    b(h(15), h(17), "Focus session", "DEEP_WORK"),
    b(h(17), h(18), "Commute home", "COMMUTE", false),
    b(h(19), h(20), "Dinner", "MEAL"),
    b(h(20), h(22), "Personal time", "PERSONAL"),
    b(h(22), h(22, 30), "Evening ritual", "RITUAL", false),
  ],
  SATURDAY: [
    b(h(7), h(8), "Slow morning", "RITUAL", false),
    b(h(8), h(9, 30), "Long workout", "EXERCISE"),
    b(h(10), h(11), "Brunch", "MEAL"),
    b(h(11), h(13), "Learning block", "LEARNING"),
    b(h(14), h(18), "Errands and family", "PERSONAL"),
    b(h(19), h(20), "Dinner", "MEAL"),
    b(h(20), h(22), "Free time", "PERSONAL"),
  ],
  SUNDAY: [
    b(h(7), h(8), "Slow morning", "RITUAL", false),
    b(h(8), h(9), "Light exercise", "EXERCISE"),
    b(h(9), h(10), "Brunch", "MEAL"),
    b(h(10), h(11, 30), "Weekly review", "ADMIN"),
    b(h(12), h(14), "Learning block", "LEARNING"),
    b(h(14), h(18), "Family and friends", "PERSONAL"),
    b(h(19), h(20), "Dinner", "MEAL"),
    b(h(20), h(21), "Plan the week", "ADMIN"),
  ],
};

export interface TemplateRow extends TemplateBlockDraft {
  id: string;
  habitId: string | null;
  projectId: string | null;
}

export interface DayBlockDraft extends TemplateBlockDraft {
  source: "TEMPLATE";
  templateBlockId: string;
  habitId: string | null;
  projectId: string | null;
}

/** A day's blocks from its template (FR-PLN-03): a copy, so later edits stay on that day. */
export function blocksFromTemplate(template: readonly TemplateRow[]): DayBlockDraft[] {
  return [...template]
    .sort((x, y) => x.startMin - y.startMin)
    .map((t) => ({
      startMin: t.startMin,
      endMin: t.endMin,
      title: t.title,
      kind: t.kind,
      movable: t.movable && !t.locked,
      locked: t.locked,
      source: "TEMPLATE",
      templateBlockId: t.id,
      habitId: t.habitId,
      projectId: t.projectId,
    }));
}

export interface FillTask {
  id: string;
  title: string;
  /** Estimate in minutes; null uses the default. */
  minutes: number | null;
}

export interface PlacementChange {
  changeId: string;
  taskId: string;
  title: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
  /** The focus block it sits inside, or null for an empty gap. */
  containerId: string | null;
  reason: string;
}

export interface FillResult {
  changes: PlacementChange[];
  unplaced: string[];
}

/** Minutes a task takes on the timeline: its estimate (or the default), in 5-minute steps. */
export const taskMinutes = (minutes: number | null) =>
  roundUp(minutes && minutes > 0 ? minutes : DEFAULT_TASK_MINUTES);

/**
 * Rule-based fill (FR-PLN-06, FR-PLN-10): tasks in the given order, each at the
 * earliest free time that fits, inside focus blocks or empty gaps. The caller
 * leaves out tasks that already have a block that day.
 */
export function fillDay(
  blocks: readonly PlanBlock[],
  tasks: readonly FillTask[],
  options: { fromMin?: number } = {},
): FillResult {
  const segments = freeSegments(blocks, options.fromMin ?? 0);
  const kindOf = new Map(blocks.map((x) => [x.id, x.kind]));
  const changes: PlacementChange[] = [];
  const unplaced: string[] = [];
  for (const task of tasks) {
    const minutes = taskMinutes(task.minutes);
    const seg = segments.find((s) => s.endMin - s.startMin >= minutes);
    if (!seg) {
      unplaced.push(task.id);
      continue;
    }
    changes.push({
      changeId: `c${changes.length + 1}`,
      taskId: task.id,
      title: task.title,
      startMin: seg.startMin,
      endMin: seg.startMin + minutes,
      kind: seg.containerId ? (kindOf.get(seg.containerId) ?? "FLEX") : "FLEX",
      containerId: seg.containerId,
      reason: seg.containerId ? "Fits in your focus time" : "Fits in a free gap",
    });
    seg.startMin += minutes;
  }
  return { changes, unplaced };
}

/**
 * Whether a proposed placement can still be applied to the day as it is now:
 * a valid range that doesn't clash with any block (a container may hold it).
 */
export function placementFits(change: PlacementChange, blocks: readonly PlanBlock[]): boolean {
  if (!validRange(change.startMin, change.endMin)) return false;
  const probe: PlanBlock = {
    id: "__probe__",
    startMin: change.startMin,
    endMin: change.endMin,
    kind: change.kind,
    movable: true,
    locked: false,
    done: false,
    taskId: change.taskId,
  };
  return !findOverlaps([...blocks, probe]).has(probe.id);
}
