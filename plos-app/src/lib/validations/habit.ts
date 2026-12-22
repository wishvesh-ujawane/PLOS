import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { RITUAL_TYPES, WORK_MODES } from "@/lib/habits";
import { expectedUpdatedAt } from "./expected-version";

/** Habits and habit logs (API §7.6, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");

const habitFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  description: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
  pillarId: id.nullable().optional(),
  workModes: z
    .array(z.enum(WORK_MODES))
    .max(4)
    .refine((v) => new Set(v).size === v.length, "Pick each work mode once.")
    .optional(),
  ritualType: z.enum(RITUAL_TYPES).nullable().optional(),
  daysOfWeek: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .refine((v) => new Set(v).size === v.length, "Pick each day once.")
    .optional(),
  timeMin: z
    .number()
    .int()
    .min(0, "Pick a time of day.")
    .max(1439, "Pick a time of day.")
    .nullable()
    .optional(),
  sortOrder: z.number().int().optional(),
};

export const habitCreateSchema = z.object(habitFields).strict();

export const habitUpdateSchema = z
  .object({
    ...habitFields,
    title: habitFields.title.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const habitsQuerySchema = z
  .object({ includeArchived: z.enum(["true", "false"]).optional() })
  .strict();

export const habitLogsQuerySchema = z.object({ from: isoDate, to: isoDate }).strict();

export const habitParamsSchema = z.object({ id });

export const habitLogParamsSchema = z.object({ id, date: isoDate });

export const habitLogBodySchema = z
  .object({
    note: z
      .string()
      .trim()
      .max(500, "Keep it under 500 characters.")
      .transform((v) => v || null)
      .nullable()
      .optional(),
  })
  .strict();

export type HabitCreateInput = z.infer<typeof habitCreateSchema>;
export type HabitUpdateInput = z.infer<typeof habitUpdateSchema>;

/** Work modes, still imported by the v1 planning code (rebuilt in Phase 7). */
export const WorkModeEnum = z.enum(WORK_MODES);
export type WorkMode = z.infer<typeof WorkModeEnum>;
