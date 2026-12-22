import { defineRoute } from "@/lib/http";
import { mobileBearerToken } from "@/lib/mobile-client";
import { signOut } from "@/server/auth/service";

/** POST /api/ext/v1/auth/sign-out: ends the Android app's session (API §8.4). */
export const POST = defineRoute({ auth: "mobile" }, async ({ req }) => {
  await signOut(mobileBearerToken(req) ?? undefined);
  return null;
});
