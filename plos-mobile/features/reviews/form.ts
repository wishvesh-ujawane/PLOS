import {
  changedElsewhere,
  changedKeys,
  openEdits,
  pick,
  type Draft,
} from "~/features/shared/edits";
import type { Review, ReviewPillar } from "./hooks";

/**
 * The weekly review's answers (PRD FR-REV-*, the web's ReviewFlow). They're
 * held for the whole review, so going back and forth never loses one, and each
 * pillar is saved on Continue. Pure.
 */
export interface PillarForm {
  score: number | null;
  nowText: string;
  targetText: string;
  nextText: string;
}
/** What the owner changed, by pillar. */
export type ReviewDrafts = Readonly<Record<string, Draft<PillarForm>>>;
export const NO_DRAFT: Draft<PillarForm> = { edits: {}, startedFrom: {} };

export function formFromPillar(row: ReviewPillar): PillarForm {
  return {
    score: row.score,
    nowText: row.nowText ?? "",
    targetText: row.targetText ?? "",
    nextText: row.nextText ?? "",
  };
}

/**
 * The body for PUT …/pillars/:pillarId, or `null` when there's nothing to save:
 * only changed fields, and the AI summary the owner has now read, which becomes
 * part of the review's history (as on the web). A field that changed elsewhere is
 * left out until the owner picks which to keep (`toDecide`).
 */
export function pillarBody(
  review: Pick<Review, "aiDraft">,
  row: ReviewPillar,
  draft: Draft<PillarForm>,
): Record<string, unknown> | null {
  const saved = formFromPillar(row);
  const open = openEdits(saved, draft.edits);
  const undecided = toDecide(row, draft);
  const form = { ...saved, ...open };
  const summary = row.summary
    ? null
    : (review.aiDraft?.pillars.find((d) => d.pillarKey === row.pillarKey)?.summary ?? null);
  const fields = pick(
    {
      score: form.score,
      nowText: form.nowText.trim() || null,
      targetText: form.targetText.trim() || null,
      nextText: form.nextText.trim() || null,
    },
    changedKeys(open).filter((key) => !undecided.includes(key)),
  );
  if (Object.keys(fields).length === 0 && !summary) return null;
  return { ...fields, ...(summary ? { summary } : {}), expectedUpdatedAt: row.updatedAt };
}

/** Answers whose saved value changed while they were being written. */
export function toDecide(row: ReviewPillar, draft: Draft<PillarForm>): (keyof PillarForm)[] {
  return changedElsewhere(formFromPillar(row), draft);
}

/** Pillars with answers that aren't saved yet; finalising saves them first. */
export function unsavedPillars(review: Pick<Review, "pillars">, drafts: ReviewDrafts) {
  return review.pillars.filter(
    (row) =>
      changedKeys(openEdits(formFromPillar(row), (drafts[row.pillarId] ?? NO_DRAFT).edits)).length >
      0,
  );
}
