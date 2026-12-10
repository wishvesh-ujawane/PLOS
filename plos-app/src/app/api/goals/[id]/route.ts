import { defineRoute } from "@/lib/http";
import { goalParamsSchema, goalUpdateSchema } from "@/lib/validations/goal";
import { deleteGoal, getGoal, updateGoal } from "@/server/goals/service";

/** GET /api/goals/:id (API §7.6). */
export const GET = defineRoute(
  { auth: "session", params: goalParamsSchema },
  async ({ userId, params }) => getGoal(userId!, params.id),
);

/** PATCH /api/goals/:id — edit, `completed`, or `archived` (API §7.6). */
export const PATCH = defineRoute(
  { auth: "session", params: goalParamsSchema, body: goalUpdateSchema },
  async ({ userId, params, body }) => updateGoal(userId!, params.id, body),
);

/** DELETE /api/goals/:id — its tasks stay, without a goal. */
export const DELETE = defineRoute(
  { auth: "session", params: goalParamsSchema },
  async ({ userId, params }) => deleteGoal(userId!, params.id),
);
