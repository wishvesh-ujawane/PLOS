import { z } from "zod";

export const NUDGE_KINDS = [
  "STALE_GOAL",
  "BROKEN_STREAK",
  "OVERDUE_TASKS",
  "EMPTY_PLAN",
  "MORNING_BRIEF",
] as const;

export const NUDGE_SEVERITIES = ["INFO", "WARN", "ALERT"] as const;
export const NUDGE_SOURCES = ["SYSTEM", "AI"] as const;

export const nudgeListQuerySchema = z.object({
  kind: z.enum(NUDGE_KINDS).optional(),
  includeDismissed: z.coerce.boolean().optional().default(false),
});

export type NudgeKind = (typeof NUDGE_KINDS)[number];
export type NudgeSeverity = (typeof NUDGE_SEVERITIES)[number];
export type NudgeSource = (typeof NUDGE_SOURCES)[number];
