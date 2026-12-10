import { defineRoute } from "@/lib/http";
import { getLoans } from "@/server/finance/service";

/** GET /api/finance/loans: the loan view (FR-FIN-10). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getLoans(userId!));
