import { defineRoute } from "@/lib/http";
import { tokenParamsSchema } from "@/lib/validations/token";
import { revokeToken } from "@/server/auth/tokens";

/** POST /api/tokens/:id/revoke — kept for audit; stops working at once (API §7.17). */
export const POST = defineRoute(
  { auth: "session", params: tokenParamsSchema },
  async ({ userId, params }) => revokeToken(userId!, params.id),
);
