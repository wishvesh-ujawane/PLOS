import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";

/**
 * Optional AI rewording of nudges (IMPLEMENTATION-PLAN 10.8, DATABASE §9.5).
 * The rules decide what to nudge and write a neutral title, which is kept; the
 * small model may reword the body to be warmer and more specific. A body with
 * money amounts or health values, or one that fails the guardrails, is
 * ignored (the rule body stays). A reworded nudge has `source: AI`.
 */
const MAX_BATCH = 10;
const MAX_BODY = 160;

const rewordSchema = z.object({
  items: z
    .array(z.object({ id: z.string(), body: z.string().trim().min(5).max(MAX_BODY) }))
    .max(MAX_BATCH),
});

const MONEY = /(₹|\brs\.?\s*\d|\binr\b|\d[\d,]*\s*(lakh|lakhs|crore|crores|k)\b)/i;
const HEALTH_VALUE =
  /\d+(\.\d+)?\s*(kg|kgs|lbs?|mg|mcg|ml|bpm|mmhg|kcal|cal|calories|steps|hours? of sleep|hrs?)\b/i;

/**
 * Pure: no money amounts or health values (PRD FR-NOT-03), and no numbers at
 * all, so a kept AI body stays true when the rule's counts change.
 */
export function isNeutral(text: string): boolean {
  return !MONEY.test(text) && !HEALTH_VALUE.test(text) && !/[\d%]/.test(text);
}

const SYSTEM = `You reword short reminders ("nudges") in PLOS, a personal life organiser.
For each nudge, rewrite only its body: one sentence, at most 25 words, warm and specific about the next step.
Keep the meaning. Never include numbers, money amounts, percentages or health values. Plain text.
Reply with JSON only: {"items": [{"id", "body"}]}.
${DATA_RULES}`;

export async function rewordNudges(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0 || !isAiConfigured()) return 0;
  const nudges = await prisma.nudge.findMany({
    where: {
      userId,
      id: { in: ids.slice(0, MAX_BATCH) },
      source: "SYSTEM",
      // Its title can be a decision marked "Don't use with AI" (FR-LIB-05).
      kind: { not: "decision_review" },
    },
    select: { id: true, kind: true, title: true, body: true },
  });
  if (nudges.length === 0) return 0;
  try {
    const result = await completeJson({
      feature: "nudge_reword",
      size: "small",
      userId,
      schema: rewordSchema,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: dataSection("nudges", JSON.stringify(nudges)) },
      ],
    });
    const known = new Set(nudges.map((n) => n.id));
    let reworded = 0;
    for (const item of result.items) {
      if (!known.has(item.id) || !isNeutral(item.body) || guardAny(item.body).replaced) continue;
      const { count } = await prisma.nudge.updateMany({
        where: { id: item.id, userId, source: "SYSTEM" },
        data: { body: item.body, source: "AI" },
      });
      reworded += count;
    }
    return reworded;
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("nudge_reword_fallback", { userId, errorCode: error.code });
    return 0;
  }
}
