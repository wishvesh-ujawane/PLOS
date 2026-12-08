import { defineRoute } from "@/lib/http";
import { idParamsSchema, taskUpdateSchema } from "@/lib/validations/task";
import { deleteTask, getTask, updateTask } from "@/server/tasks/service";

/** GET /api/tasks/:id — with subtasks (API §7.5). */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => getTask(userId!, params.id),
);

/** PATCH /api/tasks/:id */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: taskUpdateSchema },
  async ({ userId, params, body }) => updateTask(userId!, params.id, body),
);

/** DELETE /api/tasks/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteTask(userId!, params.id),
);
