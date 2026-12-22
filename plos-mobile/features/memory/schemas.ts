import type { Memory } from "@/features/memory/use-memory";
import { MEMORY_KINDS, MEMORY_STATUSES } from "@/lib/validations/memory";
import { z } from "zod";

/** Memory (API §7.15), typed against the web's shape. */
export const memorySchema: z.ZodType<Memory> = z.object({
  id: z.string(),
  kind: z.enum(MEMORY_KINDS),
  pillarId: z.string().nullable(),
  pillarKey: z.string().nullable(),
  content: z.string(),
  salience: z.number(),
  sensitivity: z.enum(["NORMAL", "PERSONAL", "SENSITIVE"]),
  status: z.enum(MEMORY_STATUSES),
  source: z.object({ type: z.string(), id: z.string().nullable(), link: z.string().nullable() }),
  pinned: z.boolean(),
  expiresAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  replaces: z.object({ id: z.string(), content: z.string() }).nullable().optional(),
});
export const memoryListSchema = z.array(memorySchema);
export type { Memory };

/** Worded as on the web (features/memory/use-memory.ts). */
export const KIND_LABELS: Record<Memory["kind"], string> = {
  FACT: "Fact",
  PREFERENCE: "Preference",
  CONTEXT: "Context",
  GOAL: "Goal",
};

export const STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "PENDING", label: "Waiting for you" },
  { value: "REJECTED", label: "Never remember" },
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];
