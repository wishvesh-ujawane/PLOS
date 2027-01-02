import "server-only";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { decisionReviewRule } from "./decision-rules";
import type { Detector } from "./detectors";

const decisionReview: Detector = {
  kind: "decision_review",
  async run(ctx) {
    const rows = await prisma.note.findMany({
      where: { userId: ctx.userId, kind: "DECISION", reviewOn: { lte: toDbDate(ctx.today) } },
      select: { id: true, title: true, pillarId: true, reviewOn: true, reviewedAt: true },
    });
    return decisionReviewRule(
      rows.map((n) => ({
        ...n,
        reviewOn: n.reviewOn ? fromDbDate(n.reviewOn) : null,
        reviewedAt: n.reviewedAt?.toISOString() ?? null,
      })),
      ctx,
    );
  },
};

export const DECISION_DETECTORS: readonly Detector[] = [decisionReview];
