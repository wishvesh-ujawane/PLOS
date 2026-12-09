import { defineRoute } from "@/lib/http";
import { reviewPillarParamsSchema, reviewPillarSchema } from "@/lib/validations/review";
import { saveReviewPillar } from "@/server/reviews/service";

/** PUT /api/reviews/:id/pillars/:pillarId: save one pillar step (API §7.9). */
export const PUT = defineRoute(
  { auth: "session", params: reviewPillarParamsSchema, body: reviewPillarSchema },
  async ({ userId, params, body }) => saveReviewPillar(userId!, params.id, params.pillarId, body),
);
