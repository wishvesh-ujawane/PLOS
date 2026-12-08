import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/task";
import { uncompleteTask } from "@/server/tasks/service";

/** POST /api/tasks/:id/uncomplete (API §7.5). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => uncompleteTask(userId!, params.id),
);
