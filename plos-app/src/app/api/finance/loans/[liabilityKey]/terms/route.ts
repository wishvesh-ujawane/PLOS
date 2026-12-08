import { defineRoute } from "@/lib/http";
import { liabilityParamsSchema, loanTermsSchema } from "@/lib/validations/finance";
import { deleteLoanTerms, setLoanTerms } from "@/server/finance/service";

/** PUT /api/finance/loans/:liabilityKey/terms: save the EMI and rate (FR-FIN-10). */
export const PUT = defineRoute(
  { auth: "session", params: liabilityParamsSchema, body: loanTermsSchema },
  async ({ userId, params, body }) => setLoanTerms(userId!, params.liabilityKey, body),
);

/** DELETE /api/finance/loans/:liabilityKey/terms */
export const DELETE = defineRoute(
  { auth: "session", params: liabilityParamsSchema },
  async ({ userId, params }) => deleteLoanTerms(userId!, params.liabilityKey),
);
