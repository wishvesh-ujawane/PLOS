import { defineRoute } from "@/lib/http";
import { nudgeParamsSchema } from "@/lib/validations/nudge";
import { dismissNudge } from "@/server/nudges/service";

/** POST /api/nudges/:id/dismiss (API §7.3). */
export const POST = defineRoute(
  { auth: "session", params: nudgeParamsSchema },
  async ({ userId, params }) => dismissNudge(userId!, params.id),
);
