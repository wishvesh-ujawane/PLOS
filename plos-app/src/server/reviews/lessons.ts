import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { PILLAR_KEYS } from "@/lib/pillars";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { proposeMemories, type ProposeCounts } from "@/server/memory/propose";
import { reviewText } from "./text";

/**
 * Lessons from weekly reviews (IMPLEMENTATION-PLAN F9, PRD FR-AIM-06): when a
 * review is finalised, the AI proposes up to 3 lessons from it and the recent
 * reviews (what worked, what pulled the owner off track, patterns across
 * weeks). They're memories from source REVIEW that always wait in Approvals;
 * once approved they reach the next review draft, the Board's wording and chat.
 * AI off or failing: no lessons this week.
 */
const MAX_LESSONS = 3;
const PAST_REVIEWS = 3;
const MAX_KNOWN = 20;
const MAX_TEXT = 4_000;

export const lessonsSchema = z.object({
  lessons: z
    .array(
      z.object({
        kind: z.enum(["PREFERENCE", "CONTEXT"]),
        pillar: z.enum(PILLAR_KEYS).nullable(),
        content: z.string().trim().min(3).max(300),
        salience: z.number().int().min(1).max(5),
        sensitivity: z.enum(["NORMAL", "PERSONAL", "SENSITIVE"]),
      }),
    )
    .max(MAX_LESSONS),
});

const SYSTEM = `You help the owner of PLOS, a personal life organiser, learn from their weekly reviews.
From this week's review and the recent ones, propose at most ${MAX_LESSONS} lessons that will help in the weeks ahead: what worked, what pulled them off track, and patterns that repeat across weeks.
Rules:
- One short, practical sentence each, in the third person ("Gets more done when Monday starts with a short plan.").
- Base every lesson on the reviews given; don't invent anything. Skip lessons already known.
- kind: PREFERENCE (how they work best) or CONTEXT (true for now, may change).
- pillar: one of ${PILLAR_KEYS.join(", ")}, or null.
- salience: 1 (minor) to 5 (central).
- sensitivity: SENSITIVE for health or money, PERSONAL for family, friends or private life, otherwise NORMAL.
Reply with JSON only: {"lessons": [...]}. Use an empty list when there's nothing new to learn.
${DATA_RULES}`;

export async function proposeReviewLessons(
  userId: string,
  reviewId: string,
  thisWeek: string,
  now = new Date(),
): Promise<ProposeCounts | null> {
  if (!isAiConfigured() || !thisWeek.trim()) return null;
  const [past, known] = await Promise.all([
    prisma.review.findMany({
      where: { userId, status: "FINAL", id: { not: reviewId } },
      orderBy: { weekStart: "desc" },
      take: PAST_REVIEWS,
      select: {
        weekStart: true,
        pillars: {
          select: {
            summary: true,
            nowText: true,
            targetText: true,
            nextText: true,
            pillar: { select: { name: true } },
          },
        },
      },
    }),
    prisma.aiMemory.findMany({
      where: { userId, sourceType: "REVIEW", status: { in: ["ACTIVE", "PENDING"] } },
      orderBy: [{ salience: "desc" }, { updatedAt: "desc" }],
      take: MAX_KNOWN,
      select: { content: true },
    }),
  ]);
  const recent = past
    .map((r) => `Week of ${r.weekStart.toISOString().slice(0, 10)}:\n${reviewText(r.pillars)}`)
    .join("\n\n")
    .slice(0, MAX_TEXT);
  try {
    const result = await completeJson({
      feature: "review_lessons",
      size: "small",
      userId,
      schema: lessonsSchema,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            dataSection("known_lessons", known.map((k) => `- ${k.content}`).join("\n") || "(none)"),
            dataSection("this_week", thisWeek.slice(0, MAX_TEXT)),
            dataSection("recent_weeks", recent || "(none)"),
          ].join("\n\n"),
        },
      ],
    });
    const counts = await proposeMemories(
      userId,
      result.lessons.map((l) => ({
        kind: l.kind,
        pillarKey: l.pillar,
        content: l.content,
        salience: l.salience,
        sensitivity: l.sensitivity,
      })),
      { type: "REVIEW", id: reviewId },
      now,
      // Owner decision (F9): every lesson waits in Approvals.
      { allPending: true },
    );
    logger.info("review_lessons_proposed", {
      userId,
      feature: "review_lessons",
      count: counts.pending,
    });
    return counts;
  } catch (error) {
    if (error instanceof AiError) return null;
    throw error;
  }
}
