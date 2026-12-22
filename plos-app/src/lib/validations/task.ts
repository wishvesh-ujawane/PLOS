import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { PRIORITIES, REPEAT_RULES, TASK_SOURCES, TASK_VIEWS } from "@/lib/tasks";
import { expectedUpdatedAt } from "./expected-version";

/** Tasks, subtasks and ranking feedback (API §7.5, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const title = z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters.");

const taskFields = {
  title,
  notes: z
    .string()
    .trim()
    .max(10_000, "Keep it under 10,000 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: isoDate.nullable().optional(),
  plannedFor: isoDate.nullable().optional(),
  estimateMin: z
    .number()
    .int("Use whole minutes.")
    .min(1, "Use 1 to 1,440 minutes.")
    .max(1440, "Use 1 to 1,440 minutes.")
    .nullable()
    .optional(),
  repeatRule: z.enum(REPEAT_RULES).optional(),
  pillarId: id.nullable().optional(),
  projectId: id.nullable().optional(),
  goalId: id.nullable().optional(),
  businessId: id.nullable().optional(),
  personId: id.nullable().optional(),
};

export const taskCreateSchema = z.object(taskFields).strict();

export const taskUpdateSchema = z
  .object({
    ...taskFields,
    title: title.optional(),
    sortOrder: z.number().int().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const tasksQuerySchema = z
  .object({
    view: z.enum(TASK_VIEWS).optional(),
    pillarId: id.optional(),
    projectId: id.optional(),
    goalId: id.optional(),
    businessId: id.optional(),
    source: z.enum(TASK_SOURCES).optional(),
    cursor: z
      .string()
      .regex(/^\d{1,6}$/, "Invalid cursor.")
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const reorderSchema = z
  .object({ ids: z.array(id).min(1).max(100, "Reorder at most 100 tasks at once.") })
  .strict();

export const subtaskCreateSchema = z
  .object({ title, completed: z.boolean().optional(), sortOrder: z.number().int().optional() })
  .strict();

export const subtaskUpdateSchema = z
  .object({
    title: title.optional(),
    completed: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  })
  .strict();

export const feedbackCreateSchema = z
  .object({
    candidateKey: z.string().min(1).max(200),
    kind: z.enum(["SNOOZE", "NOT_RELEVANT"]),
    untilDate: isoDate.optional(),
  })
  .strict()
  .refine((v) => v.kind !== "SNOOZE" || v.untilDate !== undefined, {
    path: ["untilDate"],
    message: "Pick the day to snooze until.",
  });

export const idParamsSchema = z.object({ id });

export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type TasksQuery = z.infer<typeof tasksQuerySchema>;
export type SubtaskCreateInput = z.infer<typeof subtaskCreateSchema>;
export type SubtaskUpdateInput = z.infer<typeof subtaskUpdateSchema>;
export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;
