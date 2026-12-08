import { z } from "zod";
import { projectCreateSchema } from "./project";
import { taskCreateSchema } from "./task";

/** Inbox (API §7.6, PRD FR-INB-01..02). Unknown fields are rejected. */
const content = z
  .string()
  .trim()
  .min(1, "Write something to capture.")
  .max(500, "Keep it under 500 characters.");

export const inboxCreateSchema = z.object({ content }).strict();

export const inboxUpdateSchema = z
  .object({ content: content.optional(), state: z.enum(["NEW", "PARKED"]).optional() })
  .strict();

export const inboxQuerySchema = z
  .object({
    state: z.enum(["NEW", "PARKED"]).optional(),
    cursor: z
      .string()
      .regex(/^\d{1,6}$/, "Invalid cursor.")
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const inboxConvertSchema = z.discriminatedUnion("to", [
  z.object({ to: z.literal("TASK"), fields: taskCreateSchema }).strict(),
  z.object({ to: z.literal("PROJECT"), fields: projectCreateSchema }).strict(),
]);

export const inboxParamsSchema = z.object({ id: z.string().min(1) });

export type InboxUpdateInput = z.infer<typeof inboxUpdateSchema>;
export type InboxConvertInput = z.infer<typeof inboxConvertSchema>;
