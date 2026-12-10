import { defineRoute, withMeta } from "@/lib/http";
import { taskCreateSchema, tasksQuerySchema } from "@/lib/validations/task";
import { createTask, listTasks } from "@/server/tasks/service";

/** GET /api/tasks — a task view (default TODAY), paginated (API §7.5). */
export const GET = defineRoute(
  { auth: "session", query: tasksQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor } = await listTasks(userId!, query);
    return withMeta(items, { nextCursor });
  },
);

/** POST /api/tasks */
export const POST = defineRoute(
  { auth: "session", body: taskCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createTask(userId!, body),
);
