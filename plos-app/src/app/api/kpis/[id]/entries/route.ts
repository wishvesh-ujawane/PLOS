import { defineRoute } from "@/lib/http";
import { idParamsSchema, kpiEntriesQuerySchema } from "@/lib/validations/business";
import { listKpiEntries } from "@/server/businesses/kpis";

/** GET /api/kpis/:id/entries?from&to: weekly values, oldest first (default: 12 weeks). */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema, query: kpiEntriesQuerySchema },
  async ({ userId, params, query }) => listKpiEntries(userId!, params.id, query),
);
