import { defineRoute } from "@/lib/http";
import { kpiEntryParamsSchema, kpiEntrySchema } from "@/lib/validations/business";
import { putKpiEntry } from "@/server/businesses/kpis";

/** PUT /api/kpis/:id/entries/:weekStart: the week's value (Monday, IST). */
export const PUT = defineRoute(
  { auth: "session", params: kpiEntryParamsSchema, body: kpiEntrySchema },
  async ({ userId, params, body }) => putKpiEntry(userId!, params.id, params.weekStart, body.value),
);
