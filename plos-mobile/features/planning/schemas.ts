import type { Block, Day, Proposal } from "@/features/planning/use-planning";
import { BLOCK_KINDS, WORK_MODES, type BlockKind, type WorkMode } from "@/lib/planning";
import { z } from "zod";
import { taskSchema } from "~/features/tasks/schemas";

/** Day plans (API §7.8), checked on arrival and typed against the web's DTOs. */
export const blockSchema: z.ZodType<Block> = z.object({
  id: z.string(),
  date: z.string(),
  startMin: z.number(),
  endMin: z.number(),
  title: z.string(),
  kind: z.enum(BLOCK_KINDS),
  movable: z.boolean(),
  locked: z.boolean(),
  done: z.boolean(),
  source: z.enum(["TEMPLATE", "MANUAL", "AI"]),
  taskId: z.string().nullable(),
  habitId: z.string().nullable(),
  projectId: z.string().nullable(),
  notes: z.string().nullable(),
  task: z
    .object({
      id: z.string(),
      title: z.string(),
      pillarId: z.string().nullable(),
      completed: z.boolean(),
    })
    .nullable(),
  overlapsWith: z.array(z.string()),
  containerId: z.string().nullable(),
});

export const daySchema: z.ZodType<Day> = z.object({
  date: z.string(),
  workMode: z.enum(WORK_MODES),
  edited: z.boolean(),
  blocks: z.array(blockSchema),
  unscheduledTasks: z.array(taskSchema),
});

export const proposalSchema: z.ZodType<Proposal> = z.object({
  proposalId: z.string().nullable(),
  date: z.string(),
  changes: z.array(
    z.object({
      type: z.enum(["place", "move"]),
      changeId: z.string(),
      taskId: z.string().nullable(),
      blockId: z.string().nullable(),
      title: z.string(),
      startMin: z.number(),
      endMin: z.number(),
      kind: z.enum(BLOCK_KINDS),
      containerId: z.string().nullable(),
      reason: z.string(),
      before: z.object({ startMin: z.number(), endMin: z.number() }).nullable(),
    }),
  ),
  unplaced: z.array(z.string()),
  aiStatus: z.enum(["OK", "RULES", "FALLBACK"]),
});

export type { Block, Day, Proposal };

/** Day types, short and in full, worded as on the web (features/planning/kinds.ts). */
export const MODE_LABELS: Record<WorkMode, string> = {
  WFH: "WFH",
  WFO: "WFO",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};
export const WORK_MODE_NAMES: Record<WorkMode, string> = {
  WFH: "Work from home",
  WFO: "Work from office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

/** Block types (DESIGN §8.26), worded as on the web (features/planning/kinds.ts). */
export const KIND_LABELS: Record<BlockKind, string> = {
  DEEP_WORK: "Deep work",
  MEETING: "Meeting",
  BREAK: "Break",
  EXERCISE: "Exercise",
  MEAL: "Meal",
  COMMUTE: "Commute",
  PERSONAL: "Personal",
  RITUAL: "Ritual",
  ADMIN: "Admin",
  LEARNING: "Learning",
  SLEEP: "Sleep",
  FLEX: "Flex",
};
