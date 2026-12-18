import { addDays } from "@/lib/dates";
import { isOverdue, WEEK_DAYS, type TaskView } from "@/lib/tasks";
import {
  subtaskCreateSchema,
  subtaskUpdateSchema,
  taskCreateSchema,
  taskUpdateSchema,
} from "@/lib/validations/task";
import type { QueuedChange } from "~/lib/sync/outbox";
import {
  addSubtask,
  completeTask,
  createTask,
  deleteSubtask,
  deleteTask,
  setSubtaskDone,
  uncompleteTask,
  updateTask,
} from "./offline";
import type { Task, TaskDetail } from "./schemas";

/**
 * Tasks with this phone's waiting changes laid over the saved answers
 * (ARCHITECTURE §19.5). Pure.
 */
export interface TaskRowData extends Task {
  /** A change to this task hasn't been sent yet (DESIGN §17.2). */
  waiting: boolean;
}

export interface TaskFilters {
  pillarId?: string | undefined;
  source?: Task["source"] | undefined;
}

type Membership = Pick<Task, "dueDate" | "plannedFor" | "projectId" | "completedAt">;

/** Whether a task belongs in a view: the server's rule (API §7.5, `viewWhere`). */
export function inView(task: Membership, view: TaskView, today: string): boolean {
  const open = task.completedAt === null;
  const weekEnd = addDays(today, WEEK_DAYS - 1);
  const { dueDate: due, plannedFor: planned } = task;
  switch (view) {
    case "TODAY":
      return open && ((due !== null && due <= today) || planned === today);
    case "WEEK":
      return (
        open &&
        ((due !== null && due >= today && due <= weekEnd) ||
          (planned !== null && planned >= today && planned <= weekEnd))
      );
    case "OVERDUE":
      return open && due !== null && due < today;
    case "INBOX":
      return (
        open && due === null && task.projectId === null && (planned === null || planned < today)
      );
    case "ALL":
      return open;
    case "DONE":
      return !open;
    default: {
      const exhaustive: never = view;
      return exhaustive;
    }
  }
}

function matches(task: Task, filters: TaskFilters): boolean {
  return (
    (!filters.pillarId || task.pillarId === filters.pillarId) &&
    (!filters.source || task.source === filters.source)
  );
}

const TASK_PATH = /^\/api\/tasks\/([^/]+)(?:\/(?:complete|uncomplete))?$/;
const SUBTASKS_PATH = /^\/api\/tasks\/([^/]+)\/subtasks$/;
const SUBTASK_PATH = /^\/api\/subtasks\/([^/]+)$/;

/** The task a waiting create will make, as the app shows it until the server answers. */
export function taskFromCreate(change: QueuedChange, today: string): Task | null {
  if (change.action !== createTask.name || !change.createsId) return null;
  const parsed = taskCreateSchema.safeParse(change.body);
  if (!parsed.success) return null;
  const b = parsed.data;
  return {
    id: change.createsId,
    title: b.title,
    notes: b.notes ?? null,
    priority: b.priority ?? "P3",
    dueDate: b.dueDate ?? null,
    plannedFor: b.plannedFor ?? null,
    estimateMin: b.estimateMin ?? null,
    repeatRule: b.repeatRule ?? "NONE",
    completedAt: null,
    sortOrder: 0,
    source: "MANUAL",
    pillarId: b.pillarId ?? null,
    projectId: b.projectId ?? null,
    goalId: b.goalId ?? null,
    personId: b.personId ?? null,
    createdAt: change.createdAt,
    updatedAt: change.createdAt,
    isOverdue: isOverdue(b.dueDate ?? null, false, today),
    aiBadge: null,
    subtaskCounts: { done: 0, total: 0 },
    project: null,
  };
}

/** One waiting change applied to the task it names; `null` when it deletes it. */
function applyToTask<T extends Task>(task: T, change: QueuedChange, today: string): T | null {
  switch (change.action) {
    case deleteTask.name:
      return null;
    case completeTask.name:
      return { ...task, completedAt: change.createdAt, isOverdue: false };
    case uncompleteTask.name:
      return { ...task, completedAt: null, isOverdue: isOverdue(task.dueDate, false, today) };
    case updateTask.name: {
      const parsed = taskUpdateSchema.safeParse(change.body);
      if (!parsed.success) return task;
      const p = parsed.data;
      const next: T = {
        ...task,
        ...(p.title !== undefined ? { title: p.title } : {}),
        ...(p.notes !== undefined ? { notes: p.notes } : {}),
        ...(p.priority !== undefined ? { priority: p.priority } : {}),
        ...(p.dueDate !== undefined ? { dueDate: p.dueDate } : {}),
        ...(p.plannedFor !== undefined ? { plannedFor: p.plannedFor } : {}),
        ...(p.estimateMin !== undefined ? { estimateMin: p.estimateMin } : {}),
        ...(p.repeatRule !== undefined ? { repeatRule: p.repeatRule } : {}),
        ...(p.pillarId !== undefined ? { pillarId: p.pillarId } : {}),
        ...(p.projectId !== undefined ? { projectId: p.projectId } : {}),
      };
      return { ...next, isOverdue: isOverdue(next.dueDate, next.completedAt !== null, today) };
    }
    default:
      return task;
  }
}

function taskIdOf(change: QueuedChange): string | null {
  return TASK_PATH.exec(change.path)?.[1] ?? null;
}

/**
 * One view's list with the waiting changes over it. `lingering` keeps rows
 * just ticked done in place for the undo window (DESIGN §8.4).
 */
export function withWaitingTasks(
  items: readonly Task[],
  view: TaskView,
  today: string,
  waiting: readonly QueuedChange[],
  filters: TaskFilters = {},
  lingering: ReadonlySet<string> = new Set(),
): TaskRowData[] {
  let rows: TaskRowData[] = items.map((task) => ({ ...task, waiting: false }));
  for (const change of waiting) {
    const created = taskFromCreate(change, today);
    if (created) {
      rows = [...rows.filter((row) => row.id !== created.id), { ...created, waiting: true }];
      continue;
    }
    const subtaskParent = SUBTASKS_PATH.exec(change.path)?.[1];
    if (change.action === addSubtask.name && subtaskParent) {
      rows = rows.map((row) =>
        row.id === subtaskParent
          ? {
              ...row,
              waiting: true,
              subtaskCounts: { ...row.subtaskCounts, total: row.subtaskCounts.total + 1 },
            }
          : row,
      );
      continue;
    }
    const id = taskIdOf(change);
    if (!id) continue;
    rows = rows.flatMap((row) => {
      if (row.id !== id) return [row];
      const next = applyToTask(row, change, today);
      return next ? [{ ...next, waiting: true }] : [];
    });
  }
  // Every change is applied before the view is checked, so "done, then undo"
  // before a sync leaves the task where it was. Rows the server sent unchanged
  // are already in this view.
  return rows.filter(
    (row) =>
      !row.waiting ||
      ((inView(row, view, today) || lingering.has(row.id)) && matches(row, filters)),
  );
}

/**
 * A task's details with the waiting changes over them, including one created
 * on this phone and not yet sent. `null` when there's nothing to show (unknown
 * or deleted).
 */
export function withWaitingDetail(
  saved: TaskDetail | null,
  id: string,
  today: string,
  waiting: readonly QueuedChange[],
): (TaskDetail & { waiting: boolean }) | null {
  let detail: (TaskDetail & { waiting: boolean }) | null = saved
    ? { ...saved, waiting: false }
    : null;
  for (const change of waiting) {
    const created = taskFromCreate(change, today);
    if (created) {
      if (created.id === id) detail = { ...created, subtasks: [], waiting: true };
      continue;
    }
    if (!detail) continue;
    if (change.action === addSubtask.name && SUBTASKS_PATH.exec(change.path)?.[1] === id) {
      const body = subtaskCreateSchema.safeParse(change.body);
      if (body.success && change.createsId) {
        detail = {
          ...detail,
          waiting: true,
          subtasks: [
            ...detail.subtasks,
            {
              id: change.createsId,
              taskId: id,
              title: body.data.title,
              completedAt: null,
              sortOrder: Number.MAX_SAFE_INTEGER,
            },
          ],
        };
      }
      continue;
    }
    const subtaskId = SUBTASK_PATH.exec(change.path)?.[1];
    if (subtaskId && detail.subtasks.some((s) => s.id === subtaskId)) {
      if (change.action === deleteSubtask.name) {
        detail = {
          ...detail,
          waiting: true,
          subtasks: detail.subtasks.filter((s) => s.id !== subtaskId),
        };
      } else if (change.action === setSubtaskDone.name) {
        const body = subtaskUpdateSchema.safeParse(change.body);
        const completed = body.success ? body.data.completed : undefined;
        if (completed !== undefined) {
          detail = {
            ...detail,
            waiting: true,
            subtasks: detail.subtasks.map((s) =>
              s.id === subtaskId ? { ...s, completedAt: completed ? change.createdAt : null } : s,
            ),
          };
        }
      }
      continue;
    }
    if (taskIdOf(change) === id) {
      const next = applyToTask(detail, change, today);
      detail = next ? { ...next, waiting: true } : null;
    }
  }
  if (!detail) return null;
  const done = detail.subtasks.filter((s) => s.completedAt !== null).length;
  return { ...detail, subtaskCounts: { done, total: detail.subtasks.length } };
}
