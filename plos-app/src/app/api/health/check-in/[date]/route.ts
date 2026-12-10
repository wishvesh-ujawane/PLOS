import { defineRoute } from "@/lib/http";
import { checkInParamsSchema, checkInSchema } from "@/lib/validations/health";
import { getCheckIn, saveCheckIn } from "@/server/health/service";

/** GET /api/health/check-in/:date: the day's check-in (API §7.13). */
export const GET = defineRoute(
  { auth: "session", params: checkInParamsSchema },
  async ({ userId, params }) => getCheckIn(userId!, params.date),
);

/** PUT /api/health/check-in/:date: one transaction; a left-out field stays, `null` clears it. */
export const PUT = defineRoute(
  { auth: "session", params: checkInParamsSchema, body: checkInSchema },
  async ({ userId, params, body }) => saveCheckIn(userId!, params.date, body),
);
