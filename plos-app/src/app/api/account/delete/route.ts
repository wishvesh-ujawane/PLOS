import { defineRoute } from "@/lib/http";
import { deleteAccountSchema } from "@/lib/validations/data";
import { clearedSessionCookie } from "@/server/auth/session";
import { deleteAccount } from "@/server/data/account";

/**
 * POST /api/account/delete: password + typed DELETE; everything goes (API §7.18, FR-DAT-03).
 * No `Idempotency-Key`: the request carries the password.
 */
export const POST = defineRoute(
  {
    auth: "session",
    body: deleteAccountSchema,
    idempotent: false,
    rateLimit: ({ userId }) => [{ key: `delete:user:${userId}`, limit: 3, windowSeconds: 86_400 }],
  },
  async ({ userId, body, secure, setCookie }) => {
    const result = await deleteAccount(userId!, body);
    setCookie(clearedSessionCookie(secure));
    return result;
  },
);
