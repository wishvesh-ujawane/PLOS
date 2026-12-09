import { defineRoute } from "@/lib/http";
import { checkupDoneSchema, idParamsSchema } from "@/lib/validations/health";
import { completeCheckup } from "@/server/health/checkups";

/** POST /api/checkups/:id/done: records it and moves `nextDueOn` forward. */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema, body: checkupDoneSchema },
  async ({ userId, params, body }) => completeCheckup(userId!, params.id, body.doneOn),
);
