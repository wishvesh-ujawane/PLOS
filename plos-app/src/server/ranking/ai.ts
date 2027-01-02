import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { titleForAi } from "@/lib/notes";
import { LESSONS_TITLE, buildContext } from "@/server/ai/context";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { reviewLessons } from "@/server/memory/retrieval";
import { rankedItemsSchema } from "./schema";
import type { RankedItem } from "./rules";

/**
 * AI wording for the ranking and the morning brief (PRD §8.3, §8.5;
 * ARCHITECTURE §9.7). The rules rank; the small model only rewords the top 8
 * reasons and first steps, in one batched call, and writes the brief. Results
 * are stored with the day's ranking, so the Board never waits for the AI, and
 * a failed call leaves the rule wording in place.
 */
export const AI_WORDED = 8;
const MAX_REASON_WORDS = 15;
const MAX_STEP_WORDS = 14;

const wordingSchema = z.object({
  items: z
    .array(
      z.object({
        candidateKey: z.string().min(1),
        reason: z.string().trim().min(3).max(140),
        firstStep: z.string().trim().min(3).max(160),
      }),
    )
    .max(AI_WORDED),
});
type Wording = z.infer<typeof wordingSchema>["items"][number];

const briefSchema = z.object({ brief: z.string().trim().min(10).max(600) });

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Pure: keeps AI wording from the previous ranking for items that are still
 * the same, so a re-rank doesn't lose it. The same means the title, the due
 * date and the rule's reason: "Due today" must not survive a new due date.
 */
export function carryWording(items: RankedItem[], previous: RankedItem[]): RankedItem[] {
  const before = new Map(
    previous.filter((p) => p.reasonSource === "AI").map((p) => [p.candidateKey, p]),
  );
  return items.map((item) => {
    const old = before.get(item.candidateKey);
    if (
      !old ||
      old.title !== item.title ||
      old.dueDate !== item.dueDate ||
      old.ruleReason !== item.reason
    ) {
      return item;
    }
    return {
      ...item,
      reason: old.reason,
      firstStep: old.firstStep,
      reasonSource: "AI",
      ruleReason: item.reason,
    };
  });
}

/**
 * Pure: applies the model's wording to the top items. Wording for unknown keys,
 * reasons over 15 words, or text that fails the guardrails is ignored.
 */
export function applyWording(items: RankedItem[], wording: Wording[]): RankedItem[] {
  const byKey = new Map(wording.map((w) => [w.candidateKey, w]));
  return items.map((item, index) => {
    const w = index < AI_WORDED ? byKey.get(item.candidateKey) : undefined;
    if (!w || words(w.reason) > MAX_REASON_WORDS || words(w.firstStep) > MAX_STEP_WORDS) {
      return item;
    }
    if (guardAny(w.reason).replaced || guardAny(w.firstStep).replaced) return item;
    return {
      ...item,
      reason: w.reason,
      firstStep: w.firstStep,
      reasonSource: "AI",
      ruleReason: item.ruleReason ?? item.reason,
    };
  });
}

const WORDING_SYSTEM = `You word the owner's ranked to-do list in PLOS, a personal life organiser.
For each item give:
- reason: why it matters now, at most 15 words, using only the facts given (due dates, priority, the rule's reason). Don't invent facts.
- firstStep: one concrete first action that takes a few minutes, at most 12 words.
Warm and direct. No money amounts or health values. Plain text.
Lessons from the owner's past weekly reviews, when given, may shape the wording and the first step; they never add facts.
Reply with JSON only: {"items": [{"candidateKey", "reason", "firstStep"}]}, one entry per item given.
${DATA_RULES}`;

/**
 * Rewords the top items of the stored ranking that the AI hasn't worded yet.
 * Writes only if the ranking wasn't recomputed meanwhile. Never throws for AI
 * failures (the rule wording stays).
 */
export async function wordRanking(
  userId: string,
  date: string,
): Promise<"OK" | "FALLBACK" | "SKIPPED"> {
  const key = { userId_date: { userId, date: toDbDate(date) } };
  const stored = await prisma.dailyRanking.findUnique({ where: key });
  const parsed = rankedItemsSchema.safeParse(stored?.items);
  if (!stored || !parsed.success) return "SKIPPED";
  // A decision's reminder carries its title, which may not go to the AI (FR-LIB-05).
  const todo = parsed.data
    .slice(0, AI_WORDED)
    .filter((i) => i.reasonSource === "RULE" && titleForAi(i.title, i.linkUrl) === i.title);
  if (todo.length === 0) return "SKIPPED";

  try {
    const lessons = await reviewLessons(userId, { limit: 5 });
    const context = await buildContext(userId, {
      feature: "ranking_wording",
      sections: [{ title: LESSONS_TITLE, lines: lessons, optional: true }],
    });
    const result = await completeJson({
      feature: "ranking_wording",
      size: "small",
      userId,
      schema: wordingSchema,
      messages: [
        { role: "system", content: WORDING_SYSTEM },
        {
          role: "user",
          content: [
            context,
            dataSection(
              "ranked_items",
              JSON.stringify(
                todo.map((i) => ({
                  candidateKey: i.candidateKey,
                  kind: i.kind,
                  title: i.title,
                  pillar: i.pillarKey,
                  dueDate: i.dueDate,
                  ruleReason: i.reason,
                  ruleFirstStep: i.firstStep,
                })),
              ),
            ),
          ].join("\n\n"),
        },
      ],
    });
    const items = applyWording(parsed.data, result.items);
    await prisma.dailyRanking.updateMany({
      where: { userId, date: toDbDate(date), computedAt: stored.computedAt },
      // Plain JSON objects (rankedItemsSchema); interfaces lack Prisma's index signature.
      data: { items: items as unknown as Prisma.InputJsonValue },
    });
    return "OK";
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("ranking_wording_fallback", { userId, errorCode: error.code });
    return "FALLBACK";
  }
}

export interface BriefFacts {
  dayType: string;
  firstFixed: { title: string; time: string } | null;
  overdueCount: number;
  habitsDue: number;
  keyDatesToday: string[];
  nudges: string[];
  oneThing: string | null;
  topItems: Array<{ title: string; reason: string }>;
}

const BRIEF_SYSTEM = `You write the owner's morning brief in PLOS, a personal life organiser.
2 or 3 short sentences, at most 60 words, warm and direct: what kind of day it is, the first fixed commitment, the most important thing to start with and why, and anything time-sensitive.
Use only the facts given. No money amounts or health values. Plain text, no lists.
Reply with JSON only: {"brief": "..."}.
${DATA_RULES}`;

/** Writes and stores the morning brief; null when the AI is unavailable (the card stays rule-based). */
export async function writeMorningBrief(
  userId: string,
  date: string,
  facts: BriefFacts,
): Promise<string | null> {
  try {
    const context = await buildContext(userId, { feature: "morning_brief" });
    const result = await completeJson({
      feature: "morning_brief",
      size: "small",
      userId,
      schema: briefSchema,
      messages: [
        { role: "system", content: BRIEF_SYSTEM },
        {
          role: "user",
          content: [context, dataSection("today", JSON.stringify(facts))].join("\n\n"),
        },
      ],
    });
    const guarded = guardAny(result.brief);
    if (guarded.replaced) return null;
    await prisma.dailyRanking.updateMany({
      where: { userId, date: toDbDate(date) },
      data: { brief: guarded.text },
    });
    return guarded.text;
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("morning_brief_fallback", { userId, errorCode: error.code });
    return null;
  }
}
