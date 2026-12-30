import { z } from "zod";

/** Memories (API §7.16, PRD §7.17, §8.2). Unknown fields are rejected. */
export const MEMORY_KINDS = ["FACT", "PREFERENCE", "CONTEXT", "GOAL"] as const;
export const MEMORY_STATUSES = ["ACTIVE", "PENDING", "REJECTED"] as const;
export const MEMORY_SOURCES = [
  "CHAT_MESSAGE",
  "JOURNAL",
  "DAILY_ENTRY",
  "REVIEW",
  "PROFILE_IMPORT",
  "IMPORT_BATCH",
  "JOB",
  "MANUAL",
  "LIFE_EVENT",
  "INBOX",
] as const;

const content = z
  .string()
  .trim()
  .min(1, "Write what PLOS should remember.")
  .max(500, "Keep it under 500 characters.");
const salience = z.number().int().min(1).max(5);

export const memoryCreateSchema = z
  .object({
    content,
    kind: z.enum(MEMORY_KINDS),
    pillarId: z.string().min(1).nullable().optional(),
    salience: salience.optional(),
    pinned: z.boolean().optional(),
  })
  .strict();

export const memoryUpdateSchema = z
  .object({
    content: content.optional(),
    kind: z.enum(MEMORY_KINDS).optional(),
    pillarId: z.string().min(1).nullable().optional(),
    salience: salience.optional(),
    pinned: z.boolean().optional(),
  })
  .strict();

export const memoriesQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    pillarId: z.string().min(1).optional(),
    kind: z.enum(MEMORY_KINDS).optional(),
    status: z.enum(MEMORY_STATUSES).optional(),
    sourceType: z.enum(MEMORY_SOURCES).optional(),
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const memoryParamsSchema = z.object({ id: z.string().min(1) });

export type MemoryCreateInput = z.infer<typeof memoryCreateSchema>;
export type MemoryUpdateInput = z.infer<typeof memoryUpdateSchema>;
export type MemoriesQuery = z.infer<typeof memoriesQuerySchema>;
