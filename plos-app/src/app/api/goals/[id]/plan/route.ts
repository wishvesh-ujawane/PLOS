import { defineRoute } from "@/lib/http";
import { goalParamsSchema } from "@/lib/validations/goal";
import { planGoal } from "@/server/goals/plan";

/** POST /api/goals/:id/plan: propose a plan for the goal, each item to approve (FR-GOL-04). */
export const POST = defineRoute(
  {
    auth: "session",
    params: goalParamsSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => planGoal(userId!, params.id),
);
