import { z } from "zod";

export const LearningTypeEnum = z.enum(["COURSE", "BOOK", "SKILL", "CERTIFICATION"]);
export const LearningStatusEnum = z.enum(["ACTIVE", "COMPLETED", "PAUSED", "DROPPED"]);

export const learningCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  type: LearningTypeEnum.optional().default("COURSE"),
  status: LearningStatusEnum.optional().default("ACTIVE"),
  provider: z.string().max(80).optional().or(z.literal("")),
  url: z.string().url().optional().or(z.literal("")),
  notes: z.string().max(2000).optional().or(z.literal("")),
  progress: z.number().int().min(0).max(100).optional().default(0),
  totalUnits: z.number().int().min(0).nullable().optional(),
  doneUnits: z.number().int().min(0).nullable().optional(),
  level: z.string().max(40).optional().or(z.literal("")),
});

export const learningUpdateSchema = learningCreateSchema.partial().extend({
  archived: z.boolean().optional(),
});

export type LearningCreateInput = z.infer<typeof learningCreateSchema>;
export type LearningUpdateInput = z.infer<typeof learningUpdateSchema>;
export type LearningType = z.infer<typeof LearningTypeEnum>;
export type LearningStatus = z.infer<typeof LearningStatusEnum>;
