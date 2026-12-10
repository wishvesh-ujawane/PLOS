import { defineRoute } from "@/lib/http";
import { dateParamsSchema, workModeBodySchema } from "@/lib/validations/planning";
import { setWorkMode } from "@/server/planning/service";

/** PUT /api/planning/days/:date/work-mode — 409 once the day has been edited (API §7.8). */
export const PUT = defineRoute(
  { auth: "session", params: dateParamsSchema, body: workModeBodySchema },
  async ({ userId, params, body }) => setWorkMode(userId!, params.date, body.workMode),
);
