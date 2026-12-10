import { defineRoute } from "@/lib/http";
import { reviewParamsSchema } from "@/lib/validations/review";
import { regenerateDraft } from "@/server/reviews/service";

/** POST /api/reviews/:id/draft: 202; the AI rewrites the draft after the response. */
export const POST = defineRoute(
  {
    auth: "session",
    params: reviewParamsSchema,
    status: 202,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => regenerateDraft(userId!, params.id),
);
