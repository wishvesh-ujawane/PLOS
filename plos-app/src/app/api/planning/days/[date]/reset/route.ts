import { defineRoute } from "@/lib/http";
import { dateParamsSchema } from "@/lib/validations/planning";
import { resetDay } from "@/server/planning/service";

/** POST /api/planning/days/:date/reset — re-create the day from its template (API §7.8). */
export const POST = defineRoute(
  { auth: "session", params: dateParamsSchema },
  async ({ userId, params }) => resetDay(userId!, params.date),
);
