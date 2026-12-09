import { defineRoute } from "@/lib/http";
import { reviewParamsSchema } from "@/lib/validations/review";
import { finaliseReview } from "@/server/reviews/service";

/** POST /api/reviews/:id/finalise: copies scores and status text to the pillars; 409 if final. */
export const POST = defineRoute(
  { auth: "session", params: reviewParamsSchema },
  async ({ userId, params }) => finaliseReview(userId!, params.id),
);
