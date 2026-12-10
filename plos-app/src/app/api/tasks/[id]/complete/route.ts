import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/task";
import { completeTask } from "@/server/tasks/service";

/** POST /api/tasks/:id/complete — also completes linked time blocks and creates the next repeat. */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => completeTask(userId!, params.id),
);
