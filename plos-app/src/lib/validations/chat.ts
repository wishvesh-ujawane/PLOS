import { z } from "zod";

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8000),
});

// Keep this enum in sync with PersonaId in src/lib/ai/personas.ts (ADL #23).
export const personaIdEnum = z.enum(["builder", "coach", "mentor", "tactician"]);
export type PersonaIdInput = z.infer<typeof personaIdEnum>;

// POST /api/ai/chat — streaming send
//   - sessionId optional: if omitted, a new session is created automatically
//   - content is the new user message; server appends to persisted history
export const chatSendSchema = z.object({
  sessionId: z.string().min(1).optional(),
  content: z.string().min(1).max(8000),
  persona: personaIdEnum.optional().default("builder"),
});

export const sessionCreateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  persona: personaIdEnum.optional().default("builder"),
});

export const sessionUpdateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
});

export type ChatSendRequest = z.infer<typeof chatSendSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type SessionCreateRequest = z.infer<typeof sessionCreateSchema>;
export type SessionUpdateRequest = z.infer<typeof sessionUpdateSchema>;
