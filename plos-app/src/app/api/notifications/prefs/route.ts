import { defineRoute } from "@/lib/http";
import { prefsPutSchema } from "@/lib/validations/notifications";
import { getPrefs, putPrefs } from "@/server/notifications/prefs";

/** GET /api/notifications/prefs: every type on both channels (API §7.17). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getPrefs(userId!));

/** PUT /api/notifications/prefs: replaces the whole set. */
export const PUT = defineRoute(
  { auth: "session", body: prefsPutSchema },
  async ({ userId, body }) => putPrefs(userId!, body),
);
