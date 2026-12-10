import { defineRoute } from "@/lib/http";
import { nudgeParamsSchema } from "@/lib/validations/nudge";
import { actOnNudge } from "@/server/nudges/service";

/** POST /api/nudges/:id/act — the owner followed the nudge's link (API §7.3). */
export const POST = defineRoute(
  { auth: "session", params: nudgeParamsSchema },
  async ({ userId, params }) => actOnNudge(userId!, params.id),
);
