import { z } from "zod";

/** Approvals and AI actions (API §7.16). */
export const approvalTypeSchema = z.enum([
  "TASK",
  "GOAL",
  "MEMORY",
  "MONEY",
  "HEALTH",
  "PEOPLE",
  "PLANNING",
]);

export const approvalsQuerySchema = z
  .object({
    type: approvalTypeSchema.optional(),
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const actionParamsSchema = z.object({ id: z.string().min(1) });

export const approveSchema = z
  .object({ editedPayload: z.record(z.string(), z.unknown()).optional() })
  .strict();

export const BULK_DECIDE_MAX = 50;

export const bulkSchema = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(BULK_DECIDE_MAX),
    decision: z.enum(["APPROVE", "REJECT"]),
  })
  .strict();
