/**
 * Parse the JSON envelope returned by the AI persona into typed actions.
 * Defensive — providers occasionally wrap output in code fences or include
 * extra prose. We attempt graceful recovery before giving up.
 */
import { z } from "zod";

export const featureRequestActionSchema = z.object({
  type: z.literal("feature_request"),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  area: z.string().trim().min(1).max(40).optional().default("other"),
  priority: z.enum(["P1", "P2", "P3", "P4"]).optional().default("P3"),
});

export type FeatureRequestAction = z.infer<typeof featureRequestActionSchema>;

// Discriminated union — future action types slot in here.
export const aiActionSchema = z.discriminatedUnion("type", [
  featureRequestActionSchema,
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

  // Strip markdown fences: ```json ... ```  or  ``` ... ```
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fence?.[1]) return fence[1].trim();

  // Greedy brace match — first { to last }
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    return trimmed.slice(first, last + 1);
  }
  return null;
}

/**
 * Parse raw model output into an AiEnvelope. On total failure, returns
 * a salvaged envelope with the raw text as "reply" and no actions, so the
 * UI never crashes on a misbehaving model.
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
