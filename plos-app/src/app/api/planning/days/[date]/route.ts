import { defineRoute } from "@/lib/http";
import { dateParamsSchema } from "@/lib/validations/planning";
import { getDay } from "@/server/planning/service";

/** GET /api/planning/days/:date — created from the template once (API §7.8, FR-PLN-03). */
export const GET = defineRoute(
  { auth: "session", params: dateParamsSchema },
  async ({ userId, params }) => getDay(userId!, params.date),
);
