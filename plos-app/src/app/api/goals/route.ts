import { defineRoute } from "@/lib/http";
import { goalCreateSchema, goalsQuerySchema } from "@/lib/validations/goal";
import { createGoal, listGoals } from "@/server/goals/service";

/** GET /api/goals — with `progress` and `status` (API §7.6). */
export const GET = defineRoute(
  { auth: "session", query: goalsQuerySchema },
  async ({ userId, query }) =>
    listGoals(userId!, {
      pillarId: query.pillarId,
      includeArchived: query.includeArchived === "true",
    }),
);

/** POST /api/goals */
export const POST = defineRoute(
  { auth: "session", body: goalCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createGoal(userId!, body),
);
