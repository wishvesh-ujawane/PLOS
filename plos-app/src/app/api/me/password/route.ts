import { defineRoute } from "@/lib/http";
import { changePasswordSchema } from "@/lib/validations/auth";
import { changePassword } from "@/server/auth/service";

/** POST /api/me/password — change the password; other devices are signed out (API §7.2). */
export const POST = defineRoute(
  { auth: "session", body: changePasswordSchema },
  async ({ userId, session, body }) => {
    await changePassword(userId!, session!.sessionId, body);
    return null;
  },
);
