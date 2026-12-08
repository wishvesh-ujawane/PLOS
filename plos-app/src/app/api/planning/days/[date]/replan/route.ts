import { z } from "zod";
import { defineRoute } from "@/lib/http";
import { dateParamsSchema } from "@/lib/validations/planning";
import { replanProposal } from "@/server/planning/proposals";

/** POST /api/planning/days/:date/replan — 409 with overlaps; rule-based until Phase 10. */
export const POST = defineRoute(
  {
    auth: "session",
    params: dateParamsSchema,
    body: z.object({ scope: z.literal("DAY") }).strict(),
  },
  async ({ userId, params }) => replanProposal(userId!, params.date),
);
