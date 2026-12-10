import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/profile";
import { listRevisions } from "@/server/profile/service";

/** GET /api/profile/sections/:id/revisions — newest first, ≤50. */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => listRevisions(userId!, params.id),
);
