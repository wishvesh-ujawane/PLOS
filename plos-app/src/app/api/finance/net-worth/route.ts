import { defineRoute } from "@/lib/http";
import { netWorthQuerySchema } from "@/lib/validations/finance";
import { getNetWorth } from "@/server/finance/service";

/** GET /api/finance/net-worth: the trend across planner snapshots (FR-FIN-07). */
export const GET = defineRoute(
  { auth: "session", query: netWorthQuerySchema },
  async ({ userId, query }) => getNetWorth(userId!, query),
);
