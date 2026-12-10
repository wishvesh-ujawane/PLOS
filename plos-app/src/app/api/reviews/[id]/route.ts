import { defineRoute } from "@/lib/http";
import { reviewParamsSchema, reviewPatchSchema } from "@/lib/validations/review";
import { getReview, updateReview } from "@/server/reviews/service";

/** GET /api/reviews/:id: pillars, AI draft, week numbers and proposed tasks (API §7.9). */
export const GET = defineRoute(
  { auth: "session", params: reviewParamsSchema },
  async ({ userId, params }) => getReview(userId!, params.id),
);

/** PATCH /api/reviews/:id: next week's focus pillars. */
export const PATCH = defineRoute(
  { auth: "session", params: reviewParamsSchema, body: reviewPatchSchema },
  async ({ userId, params, body }) => updateReview(userId!, params.id, body),
);
