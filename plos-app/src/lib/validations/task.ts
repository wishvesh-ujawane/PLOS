import { z } from "zod";

export const PriorityEnum = z.enum(["P1", "P2", "P3", "P4"]);
export const TaskViewEnum = z.enum(["TODAY", "WEEK", "OVERDUE", "INBOX", "ALL", "COMPLETED"]);

const isoOrDate = z
  .union([z.string().datetime(), z.string().length(0), z.date(), z.null()])
  .optional();

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  notes: z.string().max(5000).optional().or(z.literal("")),
  priority: PriorityEnum.optional().default("P3"),
  dueDate: isoOrDate,
  todayFlag: z.boolean().optional().default(false),
  completed: z.boolean().optional().default(false),
  projectId: z.string().cuid().nullable().optional(),
  order: z.number().int().optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type TaskView = z.infer<typeof TaskViewEnum>;
export type Priority = z.infer<typeof PriorityEnum>;
