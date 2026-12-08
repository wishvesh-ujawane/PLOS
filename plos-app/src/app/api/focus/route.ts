import { defineRoute } from "@/lib/http";
import { focusCreateSchema } from "@/lib/validations/focus";
import { getActiveFocus, startFocus } from "@/server/focus/service";

/** GET /api/focus — the active focus with `dayNumber`, or null (API §7.4). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getActiveFocus(userId!));

/** POST /api/focus — start a 90-day focus; 409 while one is active. */
export const POST = defineRoute(
  { auth: "session", body: focusCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => startFocus(userId!, body),
);
