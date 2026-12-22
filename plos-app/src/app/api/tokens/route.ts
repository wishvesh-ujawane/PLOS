import { defineRoute } from "@/lib/http";
import { tokenCreateSchema } from "@/lib/validations/token";
import { createToken, listTokens } from "@/server/auth/tokens";

/** GET /api/tokens — token metadata only, never secrets (API §7.17). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listTokens(userId!));

/**
 * POST /api/tokens — the secret is in this response only, so the response is never
 * stored for replay: retrying creates a new token.
 */
export const POST = defineRoute(
  { auth: "session", body: tokenCreateSchema, status: 201, idempotent: false },
  async ({ userId, body }) => createToken(userId!, body),
);
