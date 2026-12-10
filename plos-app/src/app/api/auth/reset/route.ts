import { defineRoute } from "@/lib/http";
import { HOME_PATH } from "@/lib/redirect";
import { resetSchema } from "@/lib/validations/auth";
import { resetPassword } from "@/server/auth/service";
import { sessionCookie } from "@/server/auth/session";

/** POST /api/auth/reset — new password from a reset link; all other sessions end (API §7.1). */
export const POST = defineRoute(
  { auth: "public", body: resetSchema },
  async ({ body, client, secure, setCookie }) => {
    const { user, session } = await resetPassword(body, client);
    setCookie(sessionCookie(session.token, session.expiresAt, secure));
    return { user, redirectTo: HOME_PATH };
  },
);
