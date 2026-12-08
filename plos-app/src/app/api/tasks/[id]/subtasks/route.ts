import { defineRoute } from "@/lib/http";
import { idParamsSchema, subtaskCreateSchema } from "@/lib/validations/task";
import { createSubtask } from "@/server/tasks/service";

/** POST /api/tasks/:id/subtasks (API §7.5). */
export const POST = defineRoute(
  {
    auth: "session",
    params: idParamsSchema,
    body: subtaskCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => createSubtask(userId!, params.id, body),
);
