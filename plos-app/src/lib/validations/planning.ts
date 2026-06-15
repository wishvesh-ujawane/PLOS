import { z } from "zod";
import { BlockKindEnum, BlockSourceEnum, WorkModeEnum } from "./timeBlock";

const minute = z.number().int().min(0).max(1440);

export const dayQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum.optional(),
});

export const mergedBlockSchema = z.object({
  id: z.string().min(1),
  templateSlotId: z.string().nullable(),
  persistent: z.boolean(),
  startMin: minute,
  endMin: minute,
  title: z.string(),
  kind: BlockKindEnum,
  color: z.string().nullable(),
  notes: z.string().nullable(),
  flex: z.boolean(),
  locked: z.boolean(),
  completed: z.boolean(),
  source: BlockSourceEnum,
  projectId: z.string().nullable(),
  taskId: z.string().nullable(),
  habitId: z.string().nullable(),
});

export const dayResponseSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum,
  blocks: z.array(mergedBlockSchema),
  topPriorities: z.array(z.string()),
});

export type DayResponse = z.infer<typeof dayResponseSchema>;
export type MergedBlockResponse = z.infer<typeof mergedBlockSchema>;

/* ──────────────────────────────────────────────────────────────────────── */
/* AI planner-patch                                                          */
/* ──────────────────────────────────────────────────────────────────────── */

export const plannerPatchRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  message: z.string().trim().min(1).max(500),
});

export type PlannerPatchRequest = z.infer<typeof plannerPatchRequestSchema>;

/** A single tool-call the AI may emit. Strict union so Ollama's output is
 *  forced into one of three narrow shapes — no free-form scheduling. */
export const plannerPatchActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("add_block"),
    title: z.string().trim().min(1).max(120),
    startMin: minute,
    endMin: minute,
    kind: BlockKindEnum.optional().default("PERSONAL"),
    notes: z.string().max(500).optional().nullable(),
    reason: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("move_block"),
    targetId: z.string().min(1), // either a TimeBlock id or `tpl:<slotId>`
    startMin: minute,
    endMin: minute,
    reason: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal("set_priorities"),
    priorities: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
    reason: z.string().max(200).optional(),
  }),
]);

export type PlannerPatchAction = z.infer<typeof plannerPatchActionSchema>;

export const plannerPatchEnvelopeSchema = z.object({
  reply: z.string().min(1).max(400),
  actions: z.array(plannerPatchActionSchema).min(0).max(3),
});

export type PlannerPatchEnvelope = z.infer<typeof plannerPatchEnvelopeSchema>;
