import "server-only";
import { z } from "zod";
import { PILLAR_KEYS } from "@/lib/pillars";
import type { WeekStats } from "./stats";

/**
 * `reviews.ai_draft` (DATABASE §6.18): the draft's status, the AI summary per
 * pillar and, once finalised, the week's numbers as they were. `requestedAt`
 * marks the generation in flight, so an older run finishing late can't
 * overwrite a newer request. `startedFrom` is the pillar text the review was
 * pre-filled with, so finalising can tell what the owner changed in it.
 */
const pillarTextSchema = z.object({
  nowText: z.string().nullable(),
  targetText: z.string().nullable(),
  nextText: z.string().nullable(),
});
export type PillarText = z.infer<typeof pillarTextSchema>;
export type StartedFrom = Record<string, PillarText>;

const TEXT_FIELDS = ["nowText", "targetText", "nextText"] as const;

/**
 * Pure: the text finalising writes to a pillar, which is only what the owner
 * changed in the review. A field left as it was pre-filled stays out, so an
 * edit made on the pillar meanwhile isn't reverted. Without `startedFrom` (an
 * older draft) the review's text counts unless the pillar was edited later.
 */
export function changedText(
  row: PillarText,
  startedFrom: PillarText | undefined,
  pillarEditedLater: boolean,
): Partial<PillarText> {
  if (!startedFrom && pillarEditedLater) return {};
  return Object.fromEntries(
    TEXT_FIELDS.filter((f) => !startedFrom || row[f] !== startedFrom[f]).map((f) => [f, row[f]]),
  );
}

export const draftPillarSchema = z.object({
  pillarKey: z.enum(PILLAR_KEYS),
  summary: z.string().trim().min(1).max(600),
  next: z.string().trim().max(200).nullable(),
});

export const reviewDraftSchema = z.object({
  status: z.enum(["PENDING", "READY", "FAILED"]),
  requestedAt: z.string(),
  generatedAt: z.string().nullable().default(null),
  pillars: z.array(draftPillarSchema).default([]),
  /** By pillar id; missing on drafts started before 22 Dec 2026. */
  startedFrom: z.record(z.string(), pillarTextSchema).optional(),
  /** The week's numbers frozen when the review is finalised (FR-REV-04 history). */
  finalStats: z
    .custom<WeekStats>(
      (v) => typeof v === "object" && v !== null && "weekStart" in v && "pillars" in v,
    )
    .optional(),
});

export type ReviewDraft = z.infer<typeof reviewDraftSchema>;
export type DraftPillar = z.infer<typeof draftPillarSchema>;
export type AiDraftStatus = ReviewDraft["status"];

export function parseDraft(value: unknown): ReviewDraft | null {
  const parsed = reviewDraftSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function pendingDraft(now: Date): ReviewDraft {
  return { status: "PENDING", requestedAt: now.toISOString(), generatedAt: null, pillars: [] };
}

export function failedDraft(requestedAt: string): ReviewDraft {
  return { status: "FAILED", requestedAt, generatedAt: null, pillars: [] };
}
