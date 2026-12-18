import type {
  PillarOption,
  ProjectOption,
  Subtask,
  Task,
  TaskDetail,
} from "@/features/tasks/use-tasks";
import { PILLAR_KEYS } from "@/lib/pillars";
import { PRIORITIES, REPEAT_RULES, TASK_SOURCES } from "@/lib/tasks";
import { z } from "zod";

/**
 * Task answers (API §7.5), checked on arrival and typed against the web's DTOs
 * (ARCHITECTURE §19.3), so a changed shape fails the type check.
 */
const day = z.string().nullable();

const taskShape = {
  id: z.string(),
  title: z.string(),
  notes: z.string().nullable(),
  priority: z.enum(PRIORITIES),
  dueDate: day,
  plannedFor: day,
  estimateMin: z.number().nullable(),
  repeatRule: z.enum(REPEAT_RULES),
  completedAt: z.string().nullable(),
  sortOrder: z.number(),
  source: z.enum(TASK_SOURCES),
  pillarId: z.string().nullable(),
  projectId: z.string().nullable(),
  goalId: z.string().nullable(),
  personId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  isOverdue: z.boolean(),
  aiBadge: z.object({ actionId: z.string(), undoUntil: z.string() }).nullable(),
  subtaskCounts: z.object({ done: z.number(), total: z.number() }),
  project: z.object({ id: z.string(), title: z.string() }).nullable(),
};

export const taskSchema: z.ZodType<Task> = z.object(taskShape);
export const taskListSchema = z.array(taskSchema);

export const subtaskSchema: z.ZodType<Subtask> = z.object({
  id: z.string(),
  taskId: z.string(),
  title: z.string(),
  completedAt: z.string().nullable(),
  sortOrder: z.number(),
});

export const taskDetailSchema: z.ZodType<TaskDetail> = z.object({
  ...taskShape,
  subtasks: z.array(subtaskSchema),
});

export const pillarOptionsSchema: z.ZodType<PillarOption[]> = z.array(
  z.object({ id: z.string(), key: z.enum(PILLAR_KEYS), name: z.string() }),
);

export const projectOptionsSchema: z.ZodType<ProjectOption[]> = z.array(
  z.object({ id: z.string(), title: z.string() }),
);

/** Why the AI made a task (API §9): only the reason is shown. */
export const aiActionReasonSchema = z.object({ reason: z.string().nullable() }).passthrough();

export type { PillarOption, ProjectOption, Subtask, Task, TaskDetail };
