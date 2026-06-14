/**
 * Validators for the AI Day Planner (ADL #25).
 *
 * The propose endpoint returns a `PlanProposal`. The client surfaces it for
 * review and posts the user-approved subset back to the accept endpoint.
 *
 * No DB writes happen until accept. There is no proposal table — proposals
 * live only in memory between the two calls. The client may include
 * `clientToken` for idempotency on accept (server uses it to short-circuit
 * duplicate accept clicks within a session).
 */
import { z } from "zod";
import { BlockKindEnum, WorkModeEnum } from "./timeBlock";

const minute = z.number().int().min(0).max(1440);

export const planProposalBlockSchema = z
  .object({
    /** Stable id assigned by the planner; used as a key in the review UI. */
    id: z.string().min(1).max(64),
    title: z.string().trim().min(1).max(120),
    startMin: minute,
    endMin: minute,
    kind: BlockKindEnum.default("DEEP_WORK"),
    /** Short rationale from the LLM — shown in the review pane, not persisted. */
    reason: z.string().trim().max(280).default(""),
    /** Optional cuid links surfaced by the LLM if it referenced a task/project/habit. */
    taskId: z.string().cuid().nullable().optional(),
    projectId: z.string().cuid().nullable().optional(),
    habitId: z.string().cuid().nullable().optional(),
    /** Flex/locked flags the LLM may suggest; default to flex=true, locked=false. */
    flex: z.boolean().default(true),
    locked: z.boolean().default(false),
  })
  .refine((b) => b.endMin > b.startMin, {
    message: "endMin must be greater than startMin",
    path: ["endMin"],
  });

export type PlanProposalBlock = z.infer<typeof planProposalBlockSchema>;

export const planProposalSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum,
  /** One-paragraph framing from the LLM (e.g. "Front-loaded deep work because the goals…"). */
  summary: z.string().trim().max(600).default(""),
  blocks: z.array(planProposalBlockSchema).max(40),
  /** Server-side notes about adjustments (collisions trimmed, retries, etc.). */
  notes: z.array(z.string().max(280)).default([]),
});

export type PlanProposal = z.infer<typeof planProposalSchema>;

export const planProposeRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Optional override; defaults to user.workMode or auto-from-weekday on the server. */
  workMode: WorkModeEnum.optional(),
  /** Extra freeform context from the user ("Heads-down day, no meetings."). */
  hint: z.string().trim().max(500).optional(),
});

export type PlanProposeRequest = z.infer<typeof planProposeRequestSchema>;

export const planAcceptRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum,
  /** The subset of proposal blocks the user accepted. */
  blocks: z.array(planProposalBlockSchema).min(1).max(40),
  /**
   * When true, pre-existing AI + TEMPLATE blocks overlapping any accepted
   * window are deleted before insert. Manual + locked blocks are NEVER
   * touched. Defaults to true — that's the normal "replace the AI plan
   * with the new AI plan" flow.
   */
  clearOverlappingAi: z.boolean().default(true),
});

export type PlanAcceptRequest = z.infer<typeof planAcceptRequestSchema>;

// ─── M2.5: multi-day planning ─────────────────────────────────────────────

export const planRangeRequestSchema = z
  .object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** Optional per-date work-mode override. Server defaults the rest. */
    workModeByDate: z.record(z.string(), WorkModeEnum).optional(),
    hint: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: "endDate must be on or after startDate",
    path: ["endDate"],
  });

export type PlanRangeRequest = z.infer<typeof planRangeRequestSchema>;
