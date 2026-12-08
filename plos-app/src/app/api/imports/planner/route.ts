import { defineRoute, readUploadedText } from "@/lib/http";
import { PLANNER_MAX_BYTES, createPlannerPreview } from "@/server/imports/planner/service";

/** POST /api/imports/planner: upload a planner backup and get its preview (API §7.11). */
export const POST = defineRoute(
  {
    auth: "session",
    status: 201,
    rateLimit: ({ userId }) => [{ key: `imports:user:${userId}`, limit: 30, windowSeconds: 3600 }],
  },
  async ({ req, userId }) => {
    const { text } = await readUploadedText(req, PLANNER_MAX_BYTES);
    return createPlannerPreview(userId!, text);
  },
);
