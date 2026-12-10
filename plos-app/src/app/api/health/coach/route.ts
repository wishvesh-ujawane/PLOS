import { defineRoute } from "@/lib/http";
import { coachSteps, pendingHealthSteps } from "@/server/health/coach";

/** GET /api/health/coach: the coach's steps still waiting for a decision. */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => ({
  proposals: await pendingHealthSteps(userId!),
}));

/** POST /api/health/coach: up to 3 wellness steps to accept (FR-HLT-05; wellness only). */
export const POST = defineRoute(
  {
    auth: "session",
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId }) => coachSteps(userId!),
);
