import { isOverdue } from "@/lib/tasks";
import { splitPromises } from "@/lib/relations";
import { taskCreateSchema, taskUpdateSchema } from "@/lib/validations/task";
import {
  completeTask,
  createTask,
  deleteTask,
  uncompleteTask,
  updateTask,
} from "~/features/tasks/offline";
import type { TaskRowData } from "~/features/tasks/waiting";
import type { QueuedChange } from "~/lib/sync/outbox";
import type { Person, PersonDetail, PersonPromise, Promises } from "./schemas";

/**
 * A person's promises are tasks, so this phone's waiting task changes are laid
 * over the saved answer (ARCHITECTURE §19.5, FR-REL-06). Pure.
 */
export type ShownPromise = PersonPromise & { waiting: boolean };

const TASK_PATH = /^\/api\/tasks\/([^/]+)(?:\/(?:complete|uncomplete))?$/;

/** `stillOpen` names promises just ticked, which keep their place for the undo window. */
export function withWaitingPromises(
  saved: Promises,
  personId: string,
  waiting: readonly QueuedChange[],
  today: string,
  stillOpen: ReadonlySet<string> = new Set(),
): { open: ShownPromise[]; kept: ShownPromise[] } {
  const byId = new Map<string, ShownPromise>(
    [...saved.open, ...saved.kept].map((p) => [p.id, { ...p, waiting: false }]),
  );
  for (const change of waiting) {
    if (change.action === createTask.name) {
      const body = taskCreateSchema.safeParse(change.body);
      if (!change.createsId || !body.success || body.data.personId !== personId) continue;
      byId.set(change.createsId, {
        id: change.createsId,
        title: body.data.title,
        priority: body.data.priority ?? "P3",
        dueDate: body.data.dueDate ?? null,
        plannedFor: body.data.plannedFor ?? null,
        completedAt: null,
        source: "MANUAL",
        createdAt: change.createdAt,
        waiting: true,
      });
      continue;
    }
    const id = TASK_PATH.exec(change.path)?.[1];
    const promise = id ? byId.get(id) : undefined;
    if (!promise) continue;
    if (change.action === deleteTask.name) byId.delete(promise.id);
    else if (change.action === completeTask.name) {
      byId.set(promise.id, { ...promise, completedAt: change.createdAt, waiting: true });
    } else if (change.action === uncompleteTask.name) {
      byId.set(promise.id, { ...promise, completedAt: null, waiting: true });
    } else if (change.action === updateTask.name) {
      const body = taskUpdateSchema.safeParse(change.body);
      if (!body.success) continue;
      const { title, priority, dueDate, plannedFor, personId: movedTo } = body.data;
      if (movedTo !== undefined && movedTo !== personId) byId.delete(promise.id);
      else {
        byId.set(promise.id, {
          ...promise,
          ...(title !== undefined ? { title } : {}),
          ...(priority !== undefined ? { priority } : {}),
          ...(dueDate !== undefined ? { dueDate } : {}),
          ...(plannedFor !== undefined ? { plannedFor } : {}),
          waiting: true,
        });
      }
    }
  }
  return splitPromises([...byId.values()], today, stillOpen);
}

/**
 * How many promises the People list shows as open: the server's count, moved by what
 * is still waiting here. `detail` is the person's saved page, if it was ever opened.
 */
export function waitingOpenPromises(
  person: Person,
  detail: PersonDetail | undefined,
  waiting: readonly QueuedChange[],
  today: string,
): number | undefined {
  if (person.openPromises === undefined) return undefined;
  const saved = detail?.promises ?? { open: [], kept: [] };
  const shown = withWaitingPromises(saved, person.id, waiting, today);
  return Math.max(0, person.openPromises + shown.open.length - saved.open.length);
}

/** A promise as the task row shows it (DESIGN §8.4). */
export function promiseRow(promise: ShownPromise, personId: string, today: string): TaskRowData {
  return {
    ...promise,
    personId,
    notes: null,
    estimateMin: null,
    repeatRule: "NONE",
    sortOrder: 0,
    pillarId: null,
    projectId: null,
    goalId: null,
    updatedAt: promise.createdAt,
    isOverdue: isOverdue(promise.dueDate, promise.completedAt !== null, today),
    aiBadge: null,
    subtaskCounts: { done: 0, total: 0 },
    project: null,
  };
}
