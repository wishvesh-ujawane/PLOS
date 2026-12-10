import { defineRoute } from "@/lib/http";
import { criterionCreateSchema, goalParamsSchema } from "@/lib/validations/goal";
import { addCriterion } from "@/server/goals/criteria";

/** POST /api/goals/:id/criteria: add a "done when" criterion (F7). */
export const POST = defineRoute(
  {
    auth: "session",
    params: goalParamsSchema,
    body: criterionCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => addCriterion(userId!, params.id, body.text),
);
