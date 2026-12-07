import { defineRoute } from "@/lib/http";
import { signInSchema } from "@/lib/validations/auth";
import { signIn } from "@/server/auth/service";
import { sessionCookie } from "@/server/auth/session";

/** POST /api/auth/sign-in — start a session (API §7.1). */
export const POST = defineRoute(
  { auth: "public", body: signInSchema },
  async ({ body, client, secure, setCookie }) => {
    const { user, session, redirectTo } = await signIn(body, client);
    setCookie(sessionCookie(session.token, session.expiresAt, secure));
    return { user, redirectTo };
  },
);
