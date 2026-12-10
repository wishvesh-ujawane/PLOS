import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/business";
import { nextSteps } from "@/server/businesses/coach";

/** POST /api/businesses/:id/next-steps: up to 3 coach steps to accept (FR-BIZ-05). */
export const POST = defineRoute(
  {
    auth: "session",
    params: idParamsSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => nextSteps(userId!, params.id),
);
