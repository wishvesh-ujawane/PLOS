import { defineRoute } from "@/lib/http";
import { meUpdateSchema } from "@/lib/validations/user";
import { getMe, updateMe } from "@/server/user/service";

/** GET /api/me — the signed-in owner and their settings (API §7.2). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => ({
  user: await getMe(userId!),
}));

/** PATCH /api/me — update profile and settings fields. */
export const PATCH = defineRoute(
  { auth: "session", body: meUpdateSchema },
  async ({ userId, body }) => ({ user: await updateMe(userId!, body) }),
);
