import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { AVAILABLE_MEASURES, GOAL_HORIZONS } from "@/lib/goals";
import { HEALTH_METRICS } from "@/lib/health";
import { expectedUpdatedAt } from "./expected-version";

/** Goals (API §7.6, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const value = z
  .number()
  .finite()
  .min(0, "Use 0 or more.")
  .max(999_999_999_999, "That number is too large.")
  .nullable()
  .optional();

const goalFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  description: z
    .string()
    .trim()
    .max(10_000)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  pillarId: id.nullable().optional(),
  horizon: z.enum(GOAL_HORIZONS).optional(),
  targetDate: isoDate.nullable().optional(),
  measure: z
    .string()
    .refine(
      (m) => (AVAILABLE_MEASURES as readonly string[]).includes(m),
      "Pick how this goal is measured.",
    )
    .optional(),
  unit: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  targetValue: value,
  currentValue: value,
  startValue: value,
  progress: z.number().int().min(0, "Use 0 to 100.").max(100, "Use 0 to 100.").optional(),
  habitId: id.nullable().optional(),
  businessKpiId: id.nullable().optional(),
  healthMetric: z.enum(HEALTH_METRICS).nullable().optional(),
  /** The Master Planner goal id (FR-GOL-01, DATABASE §6.10). */
  plannerGoalKey: z.string().trim().min(1).max(100).nullable().optional(),
};

/** FR-GOL-03 (F7): checkable "done" criteria, at most 20 per goal. */
export const MAX_GOAL_CRITERIA = 20;
const criterionText = z
  .string()
  .trim()
  .min(1, "Enter what has to be true.")
  .max(200, "Keep it under 200 characters.");

export const goalCreateSchema = z
  .object({
    ...goalFields,
    criteria: z
      .array(criterionText)
      .max(MAX_GOAL_CRITERIA, `Use at most ${MAX_GOAL_CRITERIA} criteria.`)
      .optional(),
  })
  .strict();

export const goalUpdateSchema = z
  .object({
    ...goalFields,
    title: goalFields.title.optional(),
    completed: z.boolean().optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const goalsQuerySchema = z
  .object({ pillarId: id.optional(), includeArchived: z.enum(["true", "false"]).optional() })
  .strict();

export const goalParamsSchema = z.object({ id });

export const criterionCreateSchema = z.object({ text: criterionText }).strict();

export const criterionUpdateSchema = z
  .object({ text: criterionText.optional(), met: z.boolean().optional() })
  .strict();

export type GoalCreateInput = z.infer<typeof goalCreateSchema>;
export type GoalUpdateInput = z.infer<typeof goalUpdateSchema>;
export type CriterionUpdateInput = z.infer<typeof criterionUpdateSchema>;
