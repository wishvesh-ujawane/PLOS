import "server-only";
import { Prisma, type Review, type ReviewPillar } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst, weekStart as weekStartOf } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { runAfterResponse } from "@/lib/http";
import { weekEndOf } from "@/lib/reviews";
import type {
  ReviewListQuery,
  ReviewPatchInput,
  ReviewPillarInput,
} from "@/lib/validations/review";
import { isAiConfigured } from "@/server/ai/gateway";
import { approvalsForSource, type ApprovalDto } from "@/server/approvals/service";
import { extractMemories } from "@/server/memory/extract";
import { runNudgeDetectors } from "@/server/nudges/service";
import { listPillars } from "@/server/pillars/service";
import { generateReviewDraft } from "./ai";
import { proposeReviewLessons } from "./lessons";
import {
  changedText,
  failedDraft,
  parseDraft,
  pendingDraft,
  type AiDraftStatus,
  type DraftPillar,
  type ReviewDraft,
  type StartedFrom,
} from "./draft";
import { weekStats, type WeekStats } from "./stats";
import { reviewText } from "./text";

/**
 * Weekly review (PRD §7.4, API §7.9). Starting a review creates a row per
 * pillar pre-filled with its current Now/Target/Next; the AI draft is written
 * in the background and the review works fully without it (FR-REV-05).
 * Finalising copies each pillar's score, and the status text the owner changed
 * in the review, to `pillars` in one transaction (DATABASE §6.19).
 */
const DEFAULT_LIMIT = 20;
const HISTORY_WEEKS = 12;
const NOT_FOUND = "This review doesn't exist.";
const FINAL = "This review is already finalised.";
const STALE = "This changed elsewhere. Reload to see the latest.";

export interface ReviewPillarDto {
  id: string;
  pillarId: string;
  pillarKey: string;
  name: string;
  score: number | null;
  nowText: string | null;
  targetText: string | null;
  nextText: string | null;
  summary: string | null;
  updatedAt: string;
}

export interface ReviewSummaryDto {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: Review["status"];
  focusPillars: string[];
  finalisedAt: string | null;
  averageScore: number | null;
}

export interface ReviewDto extends ReviewSummaryDto {
  createdAt: string;
  updatedAt: string;
  aiDraftStatus: AiDraftStatus;
  aiDraft: { generatedAt: string | null; pillars: DraftPillar[] } | null;
  pillars: ReviewPillarDto[];
  weekStats: WeekStats;
  proposals: Array<ApprovalDto & { status: string }>;
}

function average(scores: Array<number | null>): number | null {
  const rated = scores.filter((s): s is number => s !== null);
  if (rated.length === 0) return null;
  return Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10;
}

function toSummary(r: Review, rows: Array<Pick<ReviewPillar, "score">>): ReviewSummaryDto {
  const start = fromDbDate(r.weekStart);
  return {
    id: r.id,
    weekStart: start,
    weekEnd: weekEndOf(start),
    status: r.status,
    focusPillars: r.focusPillars,
    finalisedAt: r.finalisedAt?.toISOString() ?? null,
    averageScore: average(rows.map((p) => p.score)),
  };
}

async function ownedReview(userId: string, id: string): Promise<Review> {
  const review = await prisma.review.findFirst({ where: { id, userId } });
  if (!review) throw new AppError("NOT_FOUND", NOT_FOUND);
  return review;
}

function assertDraft(review: Review) {
  if (review.status !== "DRAFT") throw new AppError("CONFLICT", FINAL);
}

/** Queues the AI draft after the response; the review never waits for it. */
function scheduleDraft(userId: string, reviewId: string, draft: ReviewDraft) {
  if (draft.status !== "PENDING") return Promise.resolve();
  return runAfterResponse(async () => {
    await generateReviewDraft(userId, reviewId, draft.requestedAt);
  });
}

function newDraft(now: Date, startedFrom: StartedFrom | undefined): ReviewDraft {
  const pending = pendingDraft(now);
  return {
    ...(isAiConfigured("large") ? pending : failedDraft(pending.requestedAt)),
    ...(startedFrom ? { startedFrom } : {}),
  };
}

async function toReviewDto(userId: string, review: Review, now: Date): Promise<ReviewDto> {
  const [rows, pillars, proposals] = await Promise.all([
    prisma.reviewPillar.findMany({ where: { userId, reviewId: review.id } }),
    listPillars(userId),
    approvalsForSource(userId, "REVIEW", review.id),
  ]);
  const draft = parseDraft(review.aiDraft);
  const stats =
    draft?.finalStats ?? (await weekStats(userId, fromDbDate(review.weekStart), todayIst(now)));
  const byPillar = new Map(rows.map((r) => [r.pillarId, r]));
  return {
    ...toSummary(review, rows),
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
    aiDraftStatus: draft?.status ?? "FAILED",
    aiDraft:
      draft?.status === "READY" ? { generatedAt: draft.generatedAt, pillars: draft.pillars } : null,
    pillars: pillars.flatMap((p) => {
      const row = byPillar.get(p.id);
      if (!row) return [];
      return [
        {
          id: row.id,
          pillarId: p.id,
          pillarKey: p.key,
          name: p.name,
          score: row.score,
          nowText: row.nowText,
          targetText: row.targetText,
          nextText: row.nextText,
          summary: row.summary,
          updatedAt: row.updatedAt.toISOString(),
        },
      ];
    }),
    weekStats: stats,
    proposals,
  };
}

export async function listReviews(
  userId: string,
  query: ReviewListQuery = {},
): Promise<{ items: ReviewSummaryDto[]; nextCursor: string | null }> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.cursor ? Number(query.cursor) : 0;
  const rows = await prisma.review.findMany({
    where: { userId },
    orderBy: { weekStart: "desc" },
    skip: offset,
    take: limit + 1,
    include: { pillars: { select: { score: true } } },
  });
  return {
    items: rows.slice(0, limit).map((r) => toSummary(r, r.pillars)),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

/** Starts the review for `weekStart`, or returns the existing one (`created: false`). */
export async function startReview(
  userId: string,
  weekStart: string,
  now = new Date(),
): Promise<{ review: ReviewDto; created: boolean }> {
  const { review, created } = await createReview(userId, weekStart, now);
  if (created) {
    const draft = parseDraft(review.aiDraft);
    if (draft) await scheduleDraft(userId, review.id, draft);
  }
  return { review: await toReviewDto(userId, review, now), created };
}

/**
 * Weekly review draft job (PRD §8.5, Sunday 5 PM): starts this week's review
 * if needed and writes its AI draft, so it's ready when the owner opens it.
 */
export async function prepareWeeklyDraft(
  userId: string,
  now = new Date(),
): Promise<"READY" | "FAILED" | "SKIPPED"> {
  const { review } = await createReview(userId, weekStartOf(todayIst(now)), now);
  const draft = parseDraft(review.aiDraft);
  if (review.status !== "DRAFT" || draft?.status === "READY") return "SKIPPED";
  let requestedAt = draft?.requestedAt;
  if (draft?.status !== "PENDING") {
    const fresh = newDraft(now, draft?.startedFrom);
    await prisma.review.update({
      where: { id: review.id },
      data: { aiDraft: fresh as unknown as Prisma.InputJsonValue },
    });
    requestedAt = fresh.requestedAt;
  }
  return generateReviewDraft(userId, review.id, requestedAt!, now);
}

async function createReview(
  userId: string,
  weekStart: string,
  now: Date,
): Promise<{ review: Review; created: boolean }> {
  if (weekStart > weekStartOf(todayIst(now))) {
    throw new AppError("VALIDATION_FAILED", "You can't review a week that hasn't started.", {
      fields: { weekStart: "You can't review a week that hasn't started." },
    });
  }
  const where = { userId_weekStart: { userId, weekStart: toDbDate(weekStart) } };
  const existing = await prisma.review.findUnique({ where });
  if (existing) return { review: existing, created: false };

  const pillars = await listPillars(userId);
  const startedFrom: StartedFrom = Object.fromEntries(
    pillars.map((p) => [
      p.id,
      { nowText: p.nowText, targetText: p.targetText, nextText: p.nextText },
    ]),
  );
  try {
    const review = await prisma.$transaction(async (tx) => {
      const created = await tx.review.create({
        data: {
          userId,
          weekStart: toDbDate(weekStart),
          aiDraft: newDraft(now, startedFrom) as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.reviewPillar.createMany({
        data: pillars.map((p) => ({
          userId,
          reviewId: created.id,
          pillarId: p.id,
          nowText: p.nowText,
          targetText: p.targetText,
          nextText: p.nextText,
        })),
      });
      return created;
    });
    return { review, created: true };
  } catch (err) {
    // Started in another tab at the same moment: use that one.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { review: await prisma.review.findUniqueOrThrow({ where }), created: false };
    }
    throw err;
  }
}

export async function getReview(userId: string, id: string, now = new Date()): Promise<ReviewDto> {
  return toReviewDto(userId, await ownedReview(userId, id), now);
}

export async function saveReviewPillar(
  userId: string,
  id: string,
  pillarId: string,
  input: ReviewPillarInput,
): Promise<ReviewPillarDto> {
  const review = await ownedReview(userId, id);
  assertDraft(review);
  const row = await prisma.reviewPillar.findFirst({
    where: { userId, reviewId: id, pillarId },
    include: { pillar: { select: { key: true, name: true } } },
  });
  if (!row) throw new AppError("NOT_FOUND", "This pillar isn't part of the review.");
  const { expectedUpdatedAt, ...fields } = input;
  const updated = await prisma.reviewPillar.updateMany({
    where: {
      id: row.id,
      ...(expectedUpdatedAt ? { updatedAt: new Date(expectedUpdatedAt) } : {}),
    },
    data: fields,
  });
  if (updated.count === 0) throw new AppError("CONFLICT", STALE);
  const saved = await prisma.reviewPillar.findUniqueOrThrow({ where: { id: row.id } });
  return {
    id: saved.id,
    pillarId,
    pillarKey: row.pillar.key,
    name: row.pillar.name,
    score: saved.score,
    nowText: saved.nowText,
    targetText: saved.targetText,
    nextText: saved.nextText,
    summary: saved.summary,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function updateReview(
  userId: string,
  id: string,
  input: ReviewPatchInput,
  now = new Date(),
): Promise<ReviewDto> {
  const review = await ownedReview(userId, id);
  assertDraft(review);
  const updated = await prisma.review.update({
    where: { id },
    data: { focusPillars: input.focusPillars },
  });
  return toReviewDto(userId, updated, now);
}

/** Regenerates the AI draft (API §7.9 `POST /draft`). */
export async function regenerateDraft(
  userId: string,
  id: string,
  now = new Date(),
): Promise<{ aiDraftStatus: AiDraftStatus }> {
  const review = await ownedReview(userId, id);
  assertDraft(review);
  const draft = newDraft(now, parseDraft(review.aiDraft)?.startedFrom);
  await prisma.review.update({
    where: { id },
    data: { aiDraft: draft as unknown as Prisma.InputJsonValue },
  });
  await scheduleDraft(userId, id, draft);
  return { aiDraftStatus: draft.status };
}

/**
 * Finalise (FR-REV-04): the review becomes read-only history, and each
 * pillar's score (when given) and the status text changed in the review move to
 * `pillars`, all in one transaction. Text the owner edited on the pillar since
 * the review started stays. Memories are then learnt from what was written (FR-AIM-02).
 */
export async function finaliseReview(
  userId: string,
  id: string,
  now = new Date(),
): Promise<ReviewDto> {
  const review = await ownedReview(userId, id);
  assertDraft(review);
  const stats = await weekStats(userId, fromDbDate(review.weekStart), todayIst(now));
  const draft = parseDraft(review.aiDraft) ?? failedDraft(now.toISOString());
  // An AI draft still being written is abandoned: the owner has decided.
  const frozen: ReviewDraft = {
    ...draft,
    status: draft.status === "PENDING" ? "FAILED" : draft.status,
    finalStats: stats,
  };

  const rows = await prisma.$transaction(async (tx) => {
    const claimed = await tx.review.updateMany({
      where: { id, userId, status: "DRAFT" },
      data: {
        status: "FINAL",
        finalisedAt: now,
        aiDraft: frozen as unknown as Prisma.InputJsonValue,
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", FINAL);
    const pillarRows = await tx.reviewPillar.findMany({
      where: { userId, reviewId: id },
      include: { pillar: { select: { name: true, statusUpdatedAt: true } } },
    });
    for (const r of pillarRows) {
      const editedAt = r.pillar.statusUpdatedAt;
      await tx.pillar.update({
        where: { id: r.pillarId },
        data: {
          ...(r.score !== null ? { score: r.score } : {}),
          ...changedText(
            r,
            draft.startedFrom?.[r.pillarId],
            editedAt !== null && editedAt > r.updatedAt,
          ),
          statusUpdatedAt: now,
        },
      });
    }
    return pillarRows;
  });

  const text = reviewText(rows);
  await runAfterResponse(async () => {
    // The "review due" alert resolves at once rather than at the next hourly run.
    await runNudgeDetectors(userId, { now });
    if (text.trim()) {
      await extractMemories(
        userId,
        { sourceType: "REVIEW", sourceId: id, label: "weekly_review", text },
        now,
      );
      await proposeReviewLessons(userId, id, text, now);
    }
  });
  return getReview(userId, id, now);
}

/** Weekly scores for one pillar from finalised reviews, oldest first (FR-PIL-03). */
export async function scoreHistory(
  userId: string,
  pillarId: string,
): Promise<Array<{ weekStart: string; score: number }>> {
  const rows = await prisma.reviewPillar.findMany({
    where: { userId, pillarId, score: { not: null }, review: { status: "FINAL" } },
    orderBy: { review: { weekStart: "desc" } },
    take: HISTORY_WEEKS,
    select: { score: true, review: { select: { weekStart: true } } },
  });
  return rows
    .map((r) => ({ weekStart: fromDbDate(r.review.weekStart), score: r.score as number }))
    .reverse();
}

/** Change between each pillar's last two finalised scores (Board pillar cards, FR-BRD-02). */
export async function scoreDeltas(userId: string): Promise<Map<string, number>> {
  const rows = await prisma.reviewPillar.findMany({
    where: { userId, score: { not: null }, review: { status: "FINAL" } },
    orderBy: { review: { weekStart: "desc" } },
    take: 8 * HISTORY_WEEKS,
    select: { pillarId: true, score: true },
  });
  const seen = new Map<string, number[]>();
  for (const r of rows) {
    const list = seen.get(r.pillarId) ?? [];
    if (list.length < 2) list.push(r.score as number);
    seen.set(r.pillarId, list);
  }
  const deltas = new Map<string, number>();
  for (const [pillarId, [latest, previous]] of seen) {
    if (latest !== undefined && previous !== undefined) deltas.set(pillarId, latest - previous);
  }
  return deltas;
}
