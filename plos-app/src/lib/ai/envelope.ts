/**
 * Parse the JSON envelope returned by the AI persona into typed actions.
 * Defensive — providers occasionally wrap output in code fences or include
 * extra prose. We attempt graceful recovery before giving up.
 *
 * Action types supported (M2.2):
 *   - feature_request          → BacklogItem (source: CHAT)
 *   - create_task              → Task
 *   - create_goal              → Goal
 *   - create_idea              → Idea
 *   - create_journal_entry     → Journal
 *   - remember                 → AiMemory
 */
import { z } from "zod";

const priorityEnum = z.enum(["P1", "P2", "P3", "P4"]);

export const featureRequestActionSchema = z.object({
  type: z.literal("feature_request"),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  area: z.string().trim().min(1).max(40).optional().default("other"),
  priority: priorityEnum.optional().default("P3"),
});

export const createTaskActionSchema = z.object({
  type: z.literal("create_task"),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  priority: priorityEnum.optional().default("P3"),
  dueDate: z.string().trim().optional(),
  projectTitle: z.string().trim().max(200).optional(),
});

export const goalCategoryEnum = z.enum([
  "CAREER",
  "HEALTH",
  "LEARNING",
  "FINANCE",
  "RELATIONS",
  "PERSONAL",
]);

export const goalHorizonEnum = z.enum(["SHORT", "MEDIUM", "LONG"]);

export const createGoalActionSchema = z.object({
  type: z.literal("create_goal"),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  category: goalCategoryEnum.optional().default("PERSONAL"),
  horizon: goalHorizonEnum.optional().default("MEDIUM"),
  targetDate: z.string().trim().optional(),
});

export const createIdeaActionSchema = z.object({
  type: z.literal("create_idea"),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().max(4000).optional().default(""),
  tags: z.array(z.string().trim().max(40)).max(10).optional().default([]),
});

export const createJournalActionSchema = z.object({
  type: z.literal("create_journal_entry"),
  content: z.string().trim().min(1).max(8000),
  mood: z.string().trim().max(40).optional(),
  date: z.string().trim().optional(),
});

export const memoryKindEnum = z.enum(["FACT", "PREFERENCE", "CONTEXT", "GOAL"]);

export const rememberActionSchema = z.object({
  type: z.literal("remember"),
  kind: memoryKindEnum.optional().default("FACT"),
  content: z.string().trim().min(1).max(2000),
  salience: z.number().int().min(1).max(5).optional().default(3),
});

export type FeatureRequestAction = z.infer<typeof featureRequestActionSchema>;
export type CreateTaskAction = z.infer<typeof createTaskActionSchema>;
export type CreateGoalAction = z.infer<typeof createGoalActionSchema>;
export type CreateIdeaAction = z.infer<typeof createIdeaActionSchema>;
export type CreateJournalAction = z.infer<typeof createJournalActionSchema>;
export type RememberAction = z.infer<typeof rememberActionSchema>;

// Discriminated union of all action types the AI may emit.
export const aiActionSchema = z.discriminatedUnion("type", [
  featureRequestActionSchema,
  createTaskActionSchema,
  createGoalActionSchema,
  createIdeaActionSchema,
  createJournalActionSchema,
  rememberActionSchema,
]);

export type AiAction = z.infer<typeof aiActionSchema>;

export const envelopeSchema = z.object({
  reply: z.string().min(1),
  actions: z.array(aiActionSchema).optional().default([]),
});

export type AiEnvelope = z.infer<typeof envelopeSchema>;

/** Attempts to extract the first JSON object from a possibly-noisy string. */
function extractJsonBlock(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;

  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence?.[1]) return fence[1].trim();

  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    return trimmed.slice(first, last + 1);
  }
  return null;
}

/**
 * Parse raw model output into an AiEnvelope. On total failure, returns
 * a salvaged envelope with the raw text as "reply" and no actions.
 */
export function parseEnvelope(raw: string): AiEnvelope {
  const candidate = extractJsonBlock(raw);
  if (!candidate) {
    return { reply: raw.trim() || "(no reply)", actions: [] };
  }
  try {
    const parsed = JSON.parse(candidate);
    return envelopeSchema.parse(parsed);
  } catch {
    return { reply: raw.trim(), actions: [] };
  }
}

/**
 * Parse ONLY the actions array (used by the two-pass intent extractor).
 * Accepts either { actions: [...] } or a bare [...] array. Invalid entries
 * are silently dropped so one bad item doesn't lose the rest.
 */
export function parseActionsOnly(raw: string): AiAction[] {
  const candidate = extractJsonBlock(raw);
  // Also accept a bare array `[ ... ]`
  let jsonStr = candidate;
  if (!jsonStr) {
    const trimmed = raw.trim();
    const first = trimmed.indexOf("[");
    const last = trimmed.lastIndexOf("]");
    if (first !== -1 && last > first) jsonStr = trimmed.slice(first, last + 1);
  }
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    const arr: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { actions?: unknown[] })?.actions)
        ? ((parsed as { actions: unknown[] }).actions)
        : [];
    const out: AiAction[] = [];
    for (const item of arr) {
      const r = aiActionSchema.safeParse(item);
      if (r.success) out.push(r.data);
    }
    return out;
  } catch {
    return [];
  }
}
