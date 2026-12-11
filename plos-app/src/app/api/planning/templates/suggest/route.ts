import { defineRoute } from "@/lib/http";
import { suggestRoutine } from "@/server/planning/routine-ai";

/** POST /api/planning/templates/suggest: routine changes to approve (FR-PLN-11). */
export const POST = defineRoute(
  {
    auth: "session",
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId }) => suggestRoutine(userId!),
);
