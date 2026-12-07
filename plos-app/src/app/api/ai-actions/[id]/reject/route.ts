import { defineRoute } from "@/lib/http";
import { actionParamsSchema } from "@/lib/validations/approval";
import { rejectAction } from "@/server/approvals/service";

/** POST /api/ai-actions/:id/reject (API §7.16). */
export const POST = defineRoute(
  { auth: "session", params: actionParamsSchema },
  async ({ userId, params }) => ({ action: await rejectAction(userId!, params.id) }),
);
