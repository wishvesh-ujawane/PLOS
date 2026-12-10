import { defineRoute } from "@/lib/http";
import { bulkSchema } from "@/lib/validations/approval";
import { bulkDecide } from "@/server/approvals/service";

/** POST /api/ai-actions/bulk — each id decided separately (API §7.16). */
export const POST = defineRoute(
  { auth: "session", body: bulkSchema },
  async ({ userId, body }) => ({ results: await bulkDecide(userId!, body.ids, body.decision) }),
);
