import { defineRoute } from "@/lib/http";
import { idParamsSchema, subtaskUpdateSchema } from "@/lib/validations/task";
import { deleteSubtask, updateSubtask } from "@/server/tasks/service";

/** PATCH /api/subtasks/:id (API §7.5). */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: subtaskUpdateSchema },
  async ({ userId, params, body }) => updateSubtask(userId!, params.id, body),
);

/** DELETE /api/subtasks/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteSubtask(userId!, params.id),
);
