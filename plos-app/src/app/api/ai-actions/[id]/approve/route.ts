import { defineRoute } from "@/lib/http";
import { actionParamsSchema, approveSchema } from "@/lib/validations/approval";
import { approveAction } from "@/server/approvals/service";

/** POST /api/ai-actions/:id/approve — re-validates and re-checks ownership (API §7.16). */
export const POST = defineRoute(
  { auth: "session", params: actionParamsSchema, body: approveSchema },
  async ({ userId, params, body }) => approveAction(userId!, params.id, body.editedPayload),
);
