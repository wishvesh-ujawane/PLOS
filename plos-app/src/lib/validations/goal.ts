import { z } from "zod";

export const GoalCategoryEnum = z.enum([
  "CAREER",
  "HEALTH",
  "LEARNING",
  "FINANCE",
  "RELATIONS",
  "PERSONAL",
]);

export const GoalHorizonEnum = z.enum(["SHORT", "MEDIUM", "LONG"]);

export const goalCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(2000).optional().or(z.literal("")),
  category: GoalCategoryEnum.optional().default("PERSONAL"),
  horizon: GoalHorizonEnum.optional().default("MEDIUM"),
  targetDate: z.union([z.string(), z.date(), z.null()]).optional(),
  progress: z.number().int().min(0).max(100).optional().default(0),
  unit: z.string().max(40).optional().or(z.literal("")),
  targetValue: z.number().nullable().optional(),
  currentValue: z.number().nullable().optional(),
  milestones: z.array(z.string().max(200)).optional().default([]),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .or(z.literal("")),
});

export const goalUpdateSchema = goalCreateSchema.partial().extend({
  archived: z.boolean().optional(),
  completed: z.boolean().optional(),
});

export type GoalCreateInput = z.infer<typeof goalCreateSchema>;
export type GoalUpdateInput = z.infer<typeof goalUpdateSchema>;
export type GoalCategory = z.infer<typeof GoalCategoryEnum>;
export type GoalHorizon = z.infer<typeof GoalHorizonEnum>;
