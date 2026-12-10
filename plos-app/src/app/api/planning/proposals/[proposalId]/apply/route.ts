import { defineRoute } from "@/lib/http";
import { applyProposalSchema, proposalParamsSchema } from "@/lib/validations/planning";
import { applyProposal } from "@/server/planning/proposals";

/** POST /api/planning/proposals/:proposalId/apply — only the ticked changes (API §7.8). */
export const POST = defineRoute(
  { auth: "session", params: proposalParamsSchema, body: applyProposalSchema },
  async ({ userId, params, body }) => applyProposal(userId!, params.proposalId, body.changeIds),
);
