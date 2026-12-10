import { z } from "zod";
import { PERSONA_IDS } from "@/lib/chat";

/** Chat (API §7.15). Unknown fields are rejected. */
const title = z.string().trim().min(1, "Enter a title.").max(80, "Keep it under 80 characters.");
const persona = z.enum(PERSONA_IDS);

export const sessionCreateSchema = z
  .object({ title: title.optional(), persona: persona.optional() })
  .strict();

export const sessionUpdateSchema = z
  .object({
    title: title.optional(),
    persona: persona.optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export const sessionParamsSchema = z.object({ id: z.string().min(1) });

export const messagesQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const MESSAGE_MAX = 4_000;

/** `GET /api/chat/sessions?archived=true` lists archived chats (F2). */
export const sessionsQuerySchema = z
  .object({ archived: z.enum(["true", "false"]).optional() })
  .strict();

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Write a message.")
      .max(MESSAGE_MAX, "Keep it under 4,000 characters."),
  })
  .strict();

export type SessionCreateInput = z.infer<typeof sessionCreateSchema>;
export type SessionUpdateInput = z.infer<typeof sessionUpdateSchema>;
