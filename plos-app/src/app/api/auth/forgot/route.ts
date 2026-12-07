import { env } from "@/lib/env";
import { defineRoute, runAfterResponse } from "@/lib/http";
import { forgotSchema } from "@/lib/validations/auth";
import { requestPasswordReset } from "@/server/auth/service";

/** POST /api/auth/forgot — always the same answer, so accounts can't be discovered (API §7.1). */
export const POST = defineRoute(
  { auth: "public", body: forgotSchema },
  async ({ req, body, client }) => {
    // Production builds links only from APP_URL, never from the request's Host header.
    const appUrl = env.APP_URL ?? (env.NODE_ENV === "production" ? null : req.nextUrl.origin);
    await requestPasswordReset(body.email, client, appUrl, runAfterResponse);
    return null;
  },
);
