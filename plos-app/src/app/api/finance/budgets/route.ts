import { defineRoute } from "@/lib/http";
import { monthQuerySchema } from "@/lib/validations/finance";
import { getBudgets } from "@/server/finance/service";

/** GET /api/finance/budgets: budget vs actual per planned line (FR-FIN-08). */
export const GET = defineRoute(
  { auth: "session", query: monthQuerySchema },
  async ({ userId, query }) => getBudgets(userId!, query.month),
);
