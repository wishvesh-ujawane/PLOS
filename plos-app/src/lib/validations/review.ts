import { z } from "zod";
import { PILLAR_KEYS } from "@/lib/pillars";
import { MAX_FOCUS_PILLARS, isMonday } from "@/lib/reviews";

/** Weekly review requests (API §7.9). Unknown fields are rejected. */
const statusText = z
  .string()
  .trim()
  .max(500, "Keep it under 500 characters.")
  .transform((v) => v || null)
  .nullable()
  .optional();

export const reviewStartSchema = z
  .object({ weekStart: z.string().refine(isMonday, "Pick the Monday the week starts on.") })
  .strict();

export const reviewListQuerySchema = z
  .object({
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const reviewPillarSchema = z
  .object({
    score: z
      .number()
      .int("Use a whole number.")
      .min(1, "Use 1 to 10.")
      .max(10, "Use 1 to 10.")
      .nullable()
      .optional(),
    nowText: statusText,
    targetText: statusText,
    nextText: statusText,
    summary: z
      .string()
      .trim()
      .max(2000, "Keep it under 2,000 characters.")
      .transform((v) => v || null)
      .nullable()
      .optional(),
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .strict();

export const reviewPatchSchema = z
  .object({
    focusPillars: z
      .array(z.enum(PILLAR_KEYS))
      .max(MAX_FOCUS_PILLARS, `Pick at most ${MAX_FOCUS_PILLARS} pillars.`)
      .refine((v) => new Set(v).size === v.length, "Pick each pillar once."),
  })
  .strict();

export const reviewParamsSchema = z.object({ id: z.string().min(1) });
export const reviewPillarParamsSchema = z.object({
  id: z.string().min(1),
  pillarId: z.string().min(1),
});

export type ReviewPillarInput = z.infer<typeof reviewPillarSchema>;
export type ReviewPatchInput = z.infer<typeof reviewPatchSchema>;
export type ReviewListQuery = z.infer<typeof reviewListQuerySchema>;
