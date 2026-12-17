import { defineRoute } from "@/lib/http";
import { changePasswordSchema } from "@/lib/validations/auth";
import { changePassword } from "@/server/auth/service";

/**
 * POST /api/me/password — change the password; other devices are signed out (API §7.2).
 * No `Idempotency-Key`: a hash of the passwords would be kept for a day.
 */
export const POST = defineRoute(
  { auth: "session", body: changePasswordSchema, idempotent: false },
  async ({ userId, session, body }) => {
    await changePassword(userId!, session!.sessionId, body);
    return null;
  },
);
