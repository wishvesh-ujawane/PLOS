import { libraryLink, reviewDue } from "@/lib/notes";
import { NUDGE_TTL_DAYS, type DetectorContext, type NudgeDraft } from "./rules";

export interface DecisionRow {
  id: string;
  title: string;
  pillarId: string | null;
  reviewOn: string | null;
  reviewedAt: string | null;
}

/**
 * A decision is due for review (FR-LIB-02, PRD §8.6). The one title here that holds the
 * owner's words: it is only shown in the app. The key has the review date, so a newer
 * date nudges again even after an earlier nudge was dismissed.
 */
export function decisionReviewRule(rows: DecisionRow[], ctx: DetectorContext): NudgeDraft[] {
  return rows
    .filter((d) => reviewDue(d, ctx.today))
    .map((d) => ({
      kind: "decision_review",
      dedupeKey: `decision_review:${d.id}:${d.reviewOn}`,
      severity: "INFO",
      title: `Time to look back: ${d.title}`,
      body: "What happened, and would you decide the same again?",
      linkUrl: libraryLink(d.id),
      entityType: "note",
      entityId: d.id,
      pillarId: d.pillarId,
      expiresAt: new Date(ctx.now.getTime() + NUDGE_TTL_DAYS * 24 * 60 * 60 * 1000),
    }));
}
