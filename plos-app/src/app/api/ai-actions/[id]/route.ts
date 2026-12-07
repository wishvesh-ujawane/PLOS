import { defineRoute } from "@/lib/http";
import { actionParamsSchema } from "@/lib/validations/approval";
import { getActionDetail } from "@/server/approvals/service";

/** GET /api/ai-actions/:id — "Why this?" (API §7.16). */
export const GET = defineRoute(
  { auth: "session", params: actionParamsSchema },
  async ({ userId, params }) => getActionDetail(userId!, params.id),
);
