import { defineRoute } from "@/lib/http";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signOut } from "@/server/auth/service";
import { clearedSessionCookie } from "@/server/auth/session";

/** POST /api/auth/sign-out — end the current session and clear the cookie (API §7.1). */
export const POST = defineRoute({ auth: "public" }, async ({ req, secure, setCookie }) => {
  await signOut(req.cookies.get(SESSION_COOKIE)?.value);
  setCookie(clearedSessionCookie(secure));
  return null;
});
