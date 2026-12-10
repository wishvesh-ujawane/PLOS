import { defineRoute } from "@/lib/http";
import { dateParamsSchema, startDaySchema } from "@/lib/validations/planning";
import { getStart, startDay } from "@/server/planning/start";

/** GET /api/planning/days/:date/start — "Plan your day" data (FR-PLN-10). */
export const GET = defineRoute(
  { auth: "session", params: dateParamsSchema },
  async ({ userId, params }) => getStart(userId!, params.date),
);

/** POST /api/planning/days/:date/start — finish (with the One Thing) or skip. */
export const POST = defineRoute(
  { auth: "session", params: dateParamsSchema, body: startDaySchema },
  async ({ userId, params, body }) => startDay(userId!, params.date, body),
);
