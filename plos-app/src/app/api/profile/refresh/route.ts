import { defineRoute } from "@/lib/http";
import { refreshProfile } from "@/server/profile/service";

/** POST /api/profile/refresh: 202; the AI rewrites changed sections after the response (FR-PRF-03). */
export const POST = defineRoute(
  {
    auth: "session",
    status: 202,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId }) => refreshProfile(userId!),
);
