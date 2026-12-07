import { defineRoute, withMeta } from "@/lib/http";
import { approvalsQuerySchema } from "@/lib/validations/approval";
import { listApprovals } from "@/server/approvals/service";

/** GET /api/approvals — pending proposals, soonest expiry first (API §7.16). */
export const GET = defineRoute(
  { auth: "session", query: approvalsQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor, total } = await listApprovals(userId!, query);
    return withMeta(items, { nextCursor, total });
  },
);
