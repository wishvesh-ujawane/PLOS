import { defineRoute } from "@/lib/http";
import { signUpSchema } from "@/lib/validations/auth";
import { AFTER_SIGN_UP_PATH, signUp } from "@/server/auth/service";
import { sessionCookie } from "@/server/auth/session";

/** POST /api/auth/sign-up — create the owner while there are no users (API §7.1). */
export const POST = defineRoute(
  { auth: "public", body: signUpSchema, status: 201 },
  async ({ body, client, secure, setCookie }) => {
    const { user, session } = await signUp(body, client);
    setCookie(sessionCookie(session.token, session.expiresAt, secure));
    return { user, redirectTo: AFTER_SIGN_UP_PATH };
  },
);
