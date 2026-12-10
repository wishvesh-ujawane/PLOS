import { defineRoute } from "@/lib/http";
import { getHoldings } from "@/server/finance/service";

/** GET /api/finance/holdings: the latest snapshot's details, or null before the first one. */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getHoldings(userId!));
