import { z } from "zod";

export const WorkModeEnum = z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]);

export const habitCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(1000).optional().or(z.literal("")),
  workModes: z.array(WorkModeEnum).max(4).optional().default([]),
  isRitual: z.boolean().optional().default(false),
  ritualType: z.enum(["morning", "evening"]).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .or(z.literal("")),
  order: z.number().int().optional(),
});

export const habitUpdateSchema = habitCreateSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const habitLogToggleSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  completed: z.boolean().optional(), // if omitted, toggles
  note: z.string().max(500).optional(),
});

export type HabitCreateInput = z.infer<typeof habitCreateSchema>;
export type HabitUpdateInput = z.infer<typeof habitUpdateSchema>;
export type HabitLogToggleInput = z.infer<typeof habitLogToggleSchema>;
export type WorkMode = z.infer<typeof WorkModeEnum>;
