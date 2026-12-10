import { defineRoute } from "@/lib/http";
import { liabilityParamsSchema, prepaySchema } from "@/lib/validations/finance";
import { previewPrepayment } from "@/server/finance/service";

/** POST /api/finance/loans/:liabilityKey/prepay-preview: what-if only; nothing is saved. */
export const POST = defineRoute(
  { auth: "session", params: liabilityParamsSchema, body: prepaySchema },
  async ({ userId, params, body }) => previewPrepayment(userId!, params.liabilityKey, body.amount),
);
