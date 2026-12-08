import { defineRoute } from "@/lib/http";
import { dateParamsSchema, fillSchema } from "@/lib/validations/planning";
import { fillProposal } from "@/server/planning/proposals";

/** POST /api/planning/days/:date/fill — rule-based placement of Today tasks (API §7.8). */
export const POST = defineRoute(
  { auth: "session", params: dateParamsSchema, body: fillSchema },
  async ({ userId, params, body }) => fillProposal(userId!, params.date, body),
);
