import { z } from "zod";

export const HealthTypeEnum = z.enum(["STEPS", "SLEEP", "WATER", "WORKOUT", "WEIGHT", "MOOD"]);

export const healthLogCreateSchema = z.object({
  type: HealthTypeEnum,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number(),
  unit: z.string().max(20).optional().or(z.literal("")),
  note: z.string().max(500).optional().or(z.literal("")),
});

export const healthLogUpdateSchema = z.object({
  type: HealthTypeEnum.optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  value: z.number().optional(),
  unit: z.string().max(20).nullable().optional(),
  note: z.string().max(500).nullable().optional(),
});

export type HealthLogCreateInput = z.infer<typeof healthLogCreateSchema>;
export type HealthLogUpdateInput = z.infer<typeof healthLogUpdateSchema>;
export type HealthType = z.infer<typeof HealthTypeEnum>;
