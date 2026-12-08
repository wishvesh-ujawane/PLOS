import { defineRoute } from "@/lib/http";
import { monthQuerySchema } from "@/lib/validations/finance";
import { getOverview } from "@/server/finance/service";

/** GET /api/finance/overview: the Overview tab (API §7.10). */
export const GET = defineRoute(
  { auth: "session", query: monthQuerySchema },
  async ({ userId, query }) => getOverview(userId!, query.month),
);
