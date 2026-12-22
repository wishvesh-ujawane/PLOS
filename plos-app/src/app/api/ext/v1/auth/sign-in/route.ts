import { defineRoute } from "@/lib/http";
import { mobileSignInSchema } from "@/lib/validations/auth";
import { signInMobile } from "@/server/auth/service";

/**
 * POST /api/ext/v1/auth/sign-in: the Android app's sign-in (API §8.4). The
 * token is returned once and never set as a cookie.
 */
export const POST = defineRoute(
  { auth: "mobile-public", body: mobileSignInSchema },
  async ({ body, client }) => {
    const { user, session } = await signInMobile(body, client);
    return { token: session.token, expiresAt: session.expiresAt.toISOString(), user };
  },
);
