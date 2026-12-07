import { defineRoute } from "@/lib/http";
import { keyDateCreateSchema } from "@/lib/validations/relations";
import { createKeyDate, listKeyDates } from "@/server/relations/service";

/** GET /api/key-dates — all key dates, soonest next occurrence first (API §7.14). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listKeyDates(userId!));

/** POST /api/key-dates */
export const POST = defineRoute(
  { auth: "session", body: keyDateCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createKeyDate(userId!, body),
);
