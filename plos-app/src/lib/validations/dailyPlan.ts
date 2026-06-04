import { z } from "zod";
import { WorkModeEnum } from "./habit";

export const eveningNoteSchema = z
  .object({
    wentWell: z.string().max(2000).optional().default(""),
    blockers: z.string().max(2000).optional().default(""),
    tomorrow: z.string().max(2000).optional().default(""),
  })
  .partial();

export const dailyPlanUpsertSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum.optional(),
  topPriorities: z.array(z.string().max(500)).max(5).optional(),
  morningNote: z.string().max(2000).nullable().optional(),
  eveningNote: eveningNoteSchema.nullable().optional(),
});

export type DailyPlanUpsertInput = z.infer<typeof dailyPlanUpsertSchema>;
export type EveningNote = z.infer<typeof eveningNoteSchema>;
