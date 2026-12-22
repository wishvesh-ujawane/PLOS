import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { fromDbDate, todayIst } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { PILLAR_KEYS } from "@/lib/pillars";
import { LESSONS_TITLE, buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { expireSourceProposals, proposeAction } from "@/server/approvals/service";
import { listEntries } from "@/server/journal/service";
import { reviewLessons } from "@/server/memory/retrieval";
import { listPillars } from "@/server/pillars/service";
import { failedDraft, parseDraft, type DraftPillar, type ReviewDraft } from "./draft";
import { metricText, weekStats, type WeekStats } from "./stats";

/**
 * AI weekly review draft (PRD FR-REV-02, ARCHITECTURE §9): a summary and a
 * suggested "next" per pillar from the week's numbers, plus up to 5 proposed
 * tasks, which always wait in Approvals (tier 2, source REVIEW). The numbers
 * come from rules; the AI only words them.
 */
const MAX_TASKS = 5;
const JOURNAL_CHARS = 2_000;

const outputSchema = z.object({
  pillars: z
    .array(
      z.object({
        pillarKey: z.enum(PILLAR_KEYS),
        summary: z.string().trim().min(1).max(600),
        next: z.string().trim().max(200).nullable().optional(),
      }),
    )
    .max(8),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        pillarKey: z.enum(PILLAR_KEYS).optional(),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(MAX_TASKS),
});

const SYSTEM = `You draft the owner's weekly review in PLOS, a personal life organiser.
For each pillar given, write a short summary (2 or 3 sentences): what got done, what slipped and the key numbers, then one concrete suggested "next" for the coming week (or null).
Use only the numbers and titles given; don't invent any. Money is already rounded. No medical diagnosis or dosing, no financial product advice.
Where a lesson from past reviews applies, let it shape the suggested "next" (don't repeat it word for word).
Optionally propose up to ${MAX_TASKS} tasks for next week; the owner approves each one.
Reply with JSON only: {"pillars": [{"pillarKey", "summary", "next"}], "tasks": [{"title", "pillarKey", "reason"}]}.
${DATA_RULES}`;

function weekLines(stats: WeekStats, names: Map<string, string>): string {
  const o = stats.overall;
  const lines = [
    `Week ${stats.weekStart} to ${stats.weekEnd} (counted through ${stats.through}).`,
    `Overall: ${o.tasksDone} tasks done, ${o.tasksSlipped} slipped; habits ${o.habitsDone} of ${o.habitsDue}; One Thing done ${o.oneThingDone} of ${o.oneThingSet} days.`,
  ];
  for (const p of stats.pillars) {
    lines.push(
      [
        `${p.pillarKey} (${names.get(p.pillarId) ?? p.pillarKey}): ${p.tasksDone} tasks done, ${p.tasksSlipped} slipped; habits ${p.habitsDone} of ${p.habitsDue}.`,
        ...p.metrics.map(metricText),
        p.doneTitles.length ? `Done: ${p.doneTitles.join("; ")}` : "",
        p.slippedTitles.length ? `Slipped: ${p.slippedTitles.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  return lines.join("\n");
}

async function journalLines(userId: string, stats: WeekStats): Promise<string> {
  if (stats.through < stats.weekStart) return "";
  const entries = await listEntries(userId, stats.weekStart, stats.through);
  return entries
    .filter((e) => e.did || e.offTrack)
    .map((e) => `${e.date}: did ${e.did ?? "-"}; off track ${e.offTrack ?? "-"}`)
    .join("\n")
    .slice(0, JOURNAL_CHARS);
}

/** Writes `draft` only if the review is still a draft waiting on `requestedAt`. */
async function storeDraft(reviewId: string, requestedAt: string, draft: ReviewDraft) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.findUnique({
      where: { id: reviewId },
      select: { status: true, aiDraft: true },
    });
    const current = parseDraft(review?.aiDraft);
    if (!review || review.status !== "DRAFT" || current?.requestedAt !== requestedAt) return false;
    const { startedFrom } = current;
    const next: ReviewDraft = { ...draft, ...(startedFrom ? { startedFrom } : {}) };
    await tx.review.update({
      where: { id: reviewId },
      data: { aiDraft: next as unknown as Prisma.InputJsonValue },
    });
    return true;
  });
}

/**
 * Generates the draft requested at `requestedAt`. Never throws for AI
 * failures: the draft is marked FAILED and the review keeps its raw numbers.
 */
export async function generateReviewDraft(
  userId: string,
  reviewId: string,
  requestedAt: string,
  now = new Date(),
): Promise<"READY" | "FAILED" | "SKIPPED"> {
  const review = await prisma.review.findFirst({ where: { id: reviewId, userId } });
  if (!review || review.status !== "DRAFT") return "SKIPPED";
  if (parseDraft(review.aiDraft)?.requestedAt !== requestedAt) return "SKIPPED";
  if (!isAiConfigured("large")) {
    await storeDraft(reviewId, requestedAt, failedDraft(requestedAt));
    return "FAILED";
  }

  try {
    const stats = await weekStats(userId, fromDbDate(review.weekStart), todayIst(now));
    const pillars = await listPillars(userId);
    const names = new Map(pillars.map((p) => [p.id, p.name]));
    const lessons = await reviewLessons(userId, { includeHealth: true }, now);
    const [context, journal] = await Promise.all([
      buildContext(userId, {
        feature: "review_draft",
        includeHealth: true,
        now,
        sections: [{ title: LESSONS_TITLE, lines: lessons }],
      }),
      journalLines(userId, stats),
    ]);
    const result = await completeJson({
      feature: "review_draft",
      size: "large",
      userId,
      schema: outputSchema,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            context,
            dataSection("week", weekLines(stats, names)),
            journal ? dataSection("journal", journal) : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
    });

    const seen = new Set<string>();
    const drafted: DraftPillar[] = result.pillars.flatMap((p) => {
      if (seen.has(p.pillarKey)) return [];
      seen.add(p.pillarKey);
      const next = p.next ? guardAny(p.next).text : null;
      return [{ pillarKey: p.pillarKey, summary: guardAny(p.summary).text, next }];
    });
    const stored = await storeDraft(reviewId, requestedAt, {
      status: "READY",
      requestedAt,
      generatedAt: now.toISOString(),
      pillars: drafted,
    });
    if (!stored) return "SKIPPED";

    await expireSourceProposals(userId, "REVIEW", reviewId, now);
    for (const task of result.tasks) {
      await proposeAction(
        userId,
        {
          type: "task.create",
          payload: { title: task.title, ...(task.pillarKey ? { pillarKey: task.pillarKey } : {}) },
          reason: task.reason,
          sourceType: "REVIEW",
          sourceId: reviewId,
        },
        now,
      ).catch((err: unknown) => {
        if (!(err instanceof AppError)) throw err;
        logger.warn("review_task_skipped", { userId, errorCode: err.code });
      });
    }
    return "READY";
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("review_draft_fallback", { userId, errorCode: error.code });
    await storeDraft(reviewId, requestedAt, failedDraft(requestedAt));
    return "FAILED";
  }
}
