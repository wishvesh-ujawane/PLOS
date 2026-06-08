import { z } from "zod";

export const AI_MEMORY_KINDS = ["FACT", "PREFERENCE", "CONTEXT", "GOAL"] as const;
export const AI_MEMORY_SOURCES = ["CHAT", "SYSTEM", "MANUAL"] as const;

export const memoryCreateSchema = z.object({
  kind: z.enum(AI_MEMORY_KINDS),
  content: z.string().min(1).max(2000),
  salience: z.number().int().min(1).max(5).default(3),
  source: z.enum(AI_MEMORY_SOURCES).default("MANUAL"),
  sourceSessionId: z.string().optional(),
  pinned: z.boolean().default(false),
  expiresAt: z.string().datetime().optional(),
});

export const memoryUpdateSchema = z.object({
  kind: z.enum(AI_MEMORY_KINDS).optional(),
  content: z.string().min(1).max(2000).optional(),
  salience: z.number().int().min(1).max(5).optional(),
  pinned: z.boolean().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export type MemoryCreateRequest = z.infer<typeof memoryCreateSchema>;
export type MemoryUpdateRequest = z.infer<typeof memoryUpdateSchema>;
