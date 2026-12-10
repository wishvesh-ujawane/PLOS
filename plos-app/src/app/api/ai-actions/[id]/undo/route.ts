import { defineRoute } from "@/lib/http";
import { actionParamsSchema } from "@/lib/validations/approval";
import { undoAction } from "@/server/approvals/service";

/** POST /api/ai-actions/:id/undo — tier 1 inside its window; 409 otherwise (API §7.16). */
export const POST = defineRoute(
  { auth: "session", params: actionParamsSchema },
  async ({ userId, params }) => ({ action: await undoAction(userId!, params.id) }),
);
