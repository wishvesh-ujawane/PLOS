import { defineRoute } from "@/lib/http";
import { criterionUpdateSchema, goalParamsSchema } from "@/lib/validations/goal";
import { deleteCriterion, updateCriterion } from "@/server/goals/criteria";

/** PATCH /api/goal-criteria/:id: edit, or tick with `{ met: true }` (F7). */
export const PATCH = defineRoute(
  { auth: "session", params: goalParamsSchema, body: criterionUpdateSchema },
  async ({ userId, params, body }) => updateCriterion(userId!, params.id, body),
);

/** DELETE /api/goal-criteria/:id */
export const DELETE = defineRoute(
  { auth: "session", params: goalParamsSchema },
  async ({ userId, params }) => deleteCriterion(userId!, params.id),
);
