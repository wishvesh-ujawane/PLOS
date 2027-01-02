import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { BLOCK_KINDS, DAY_MINUTES, WORK_MODES } from "@/lib/planning";
import { expectedUpdatedAt } from "./expected-version";

/** Planning (API §7.8, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const minute = z
  .number()
  .int("Use whole minutes.")
  .min(0, "Times run from midnight to midnight.")
  .max(DAY_MINUTES, "Times run from midnight to midnight.");
const title = z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters.");
const notes = z
  .string()
  .trim()
  .max(2000, "Keep it under 2,000 characters.")
  .transform((v) => v || null)
  .nullable()
  .optional();

export const workModeSchema = z.enum(WORK_MODES);
export const blockKindSchema = z.enum(BLOCK_KINDS);

export const dateParamsSchema = z.object({
  date: z.string().refine(isIsoDate, "Use a date like 2026-12-08."),
});
export const idParamsSchema = z.object({ id });
export const workModeParamsSchema = z.object({ workMode: workModeSchema });

export const blockCreateSchema = z
  .object({
    startMin: minute,
    endMin: minute,
    title,
    kind: blockKindSchema,
    movable: z.boolean().optional(),
    locked: z.boolean().optional(),
    taskId: id.nullable().optional(),
    habitId: id.nullable().optional(),
    projectId: id.nullable().optional(),
    notes,
  })
  .strict();

export const blockUpdateSchema = blockCreateSchema
  .partial()
  .extend({ done: z.boolean().optional(), expectedUpdatedAt })
  .strict();

export const scheduleTaskSchema = z
  .object({ taskId: id, startMin: minute, endMin: minute })
  .strict();

export const workModeBodySchema = z.object({ workMode: workModeSchema }).strict();

export const templateBlockCreateSchema = z
  .object({
    startMin: minute,
    endMin: minute,
    title,
    kind: blockKindSchema,
    movable: z.boolean().optional(),
    locked: z.boolean().optional(),
    habitId: id.nullable().optional(),
    projectId: id.nullable().optional(),
  })
  .strict();

export const templateBlockUpdateSchema = templateBlockCreateSchema
  .partial()
  .extend({ expectedUpdatedAt })
  .strict();

export const templatesQuerySchema = z.object({ workMode: workModeSchema.optional() }).strict();

export const fillSchema = z
  .object({
    tasks: z
      .array(
        z
          .object({
            taskId: id,
            minutes: z
              .number()
              .int()
              .min(1, "Use 1 minute or more.")
              .max(720)
              .nullable()
              .optional(),
          })
          .strict(),
      )
      .max(50)
      .optional(),
  })
  .strict();

export const applyProposalSchema = z
  .object({ changeIds: z.array(z.string().min(1).max(20)).max(100) })
  .strict();

export const proposalParamsSchema = z.object({ proposalId: id });

export const startDaySchema = z
  .object({
    oneThing: z
      .string()
      .trim()
      .max(500, "Keep it under 500 characters.")
      .transform((v) => v || null)
      .nullable()
      .optional(),
    skip: z.boolean().optional(),
  })
  .strict();

export type StartDayInput = z.infer<typeof startDaySchema>;
export type FillInput = z.infer<typeof fillSchema>;
export type BlockCreateInput = z.infer<typeof blockCreateSchema>;
export type BlockUpdateInput = z.infer<typeof blockUpdateSchema>;
export type ScheduleTaskInput = z.infer<typeof scheduleTaskSchema>;
export type TemplateBlockCreateInput = z.infer<typeof templateBlockCreateSchema>;
export type TemplateBlockUpdateInput = z.infer<typeof templateBlockUpdateSchema>;
