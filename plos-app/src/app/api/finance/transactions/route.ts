import { defineRoute, withMeta } from "@/lib/http";
import { transactionsQuerySchema } from "@/lib/validations/finance";
import { listTransactions } from "@/server/finance/service";

/** GET /api/finance/transactions: imported rows, read-only, newest first (API §7.10). */
export const GET = defineRoute(
  { auth: "session", query: transactionsQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor } = await listTransactions(userId!, query);
    return withMeta(items, { nextCursor });
  },
);
