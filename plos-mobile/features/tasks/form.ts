import {
  taskCreateSchema,
  type TaskCreateInput,
  type TaskUpdateInput,
} from "@/lib/validations/task";
import type { Priority, RepeatRule } from "@/lib/tasks";
import { pick } from "~/features/shared/edits";
import type { Task } from "./schemas";

/**
 * The task form (the web's TaskForm, DESIGN §9): values as typed, and the
 * request body checked with the shared schema on the phone, because a change
 * made offline has no server to check it until later. Pure.
 */
export interface TaskFormValues {
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string;
  /** "Add to Today": plans the task for today without changing its due date. */
  today: boolean;
  estimateMin: string;
  repeatRule: RepeatRule;
  pillarId: string;
  projectId: string;
}

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  NONE: "Doesn't repeat",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
  YEARLY: "Every year",
};

export function formFromTask(
  task: Task | null,
  today: string,
  defaults: Partial<TaskFormValues> = {},
): TaskFormValues {
  return {
    title: task?.title ?? "",
    notes: task?.notes ?? "",
    priority: task?.priority ?? "P3",
    dueDate: task?.dueDate ?? "",
    today: task ? task.plannedFor === today : false,
    estimateMin: task?.estimateMin ? String(task.estimateMin) : "",
    repeatRule: task?.repeatRule ?? "NONE",
    pillarId: task?.pillarId ?? "",
    projectId: task?.projectId ?? "",
    ...defaults,
  };
}

export type TaskFormResult =
  | { ok: true; body: TaskCreateInput }
  | { ok: false; fields: Partial<Record<keyof TaskFormValues, string>> };

/** The body for POST/PATCH /api/tasks (API §7.5), or the fields to fix. */
export function checkTaskForm(
  form: TaskFormValues,
  task: Task | null,
  today: string,
): TaskFormResult {
  const estimate = form.estimateMin.trim();
  if (estimate && !/^\d+$/.test(estimate)) {
    return { ok: false, fields: { estimateMin: "Use whole minutes." } };
  }
  // A plan for another day is kept unless "Add to Today" now covers it.
  const plannedFor = form.today
    ? today
    : task?.plannedFor && task.plannedFor !== today
      ? task.plannedFor
      : null;
  const parsed = taskCreateSchema.safeParse({
    title: form.title,
    notes: form.notes,
    priority: form.priority,
    dueDate: form.dueDate.trim() || null,
    plannedFor,
    estimateMin: estimate ? Number(estimate) : null,
    repeatRule: form.repeatRule,
    pillarId: form.pillarId || null,
    projectId: form.projectId || null,
  });
  if (parsed.success) return { ok: true, body: parsed.data };
  const fields: Partial<Record<keyof TaskFormValues, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in form && !(key in fields)) {
      fields[key as keyof TaskFormValues] = issue.message;
    }
  }
  return { ok: false, fields };
}

/**
 * The body for PATCH /api/tasks/:id: only the fields the owner changed, so an
 * edit made elsewhere to another field isn't put back (absent = unchanged).
 */
export function checkTaskEdit(
  form: TaskFormValues,
  changed: readonly (keyof TaskFormValues)[],
  task: Task,
  today: string,
): { ok: true; title: string; patch: TaskUpdateInput } | Extract<TaskFormResult, { ok: false }> {
  const checked = checkTaskForm(form, task, today);
  if (!checked.ok) return checked;
  const keys = changed.map((key) => (key === "today" ? "plannedFor" : key));
  return { ok: true, title: checked.body.title, patch: pick(checked.body, keys) };
}

/** The form as the saved task will show it: trimmed, and the estimate as a number. */
export function storedTaskForm(form: TaskFormValues): TaskFormValues {
  const estimate = form.estimateMin.trim();
  return {
    ...form,
    title: form.title.trim(),
    notes: form.notes.trim(),
    dueDate: form.dueDate.trim(),
    estimateMin: estimate ? String(Number(estimate)) : "",
  };
}

export function estimateLabel(minutes: number | null): string | undefined {
  if (!minutes) return undefined;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}
