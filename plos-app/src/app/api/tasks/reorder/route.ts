import { defineRoute } from "@/lib/http";
import { reorderSchema } from "@/lib/validations/task";
import { reorderTasks } from "@/server/tasks/service";

/** POST /api/tasks/reorder — `{ ids }` in their new order (API §7.5). */
export const POST = defineRoute(
  { auth: "session", body: reorderSchema },
  async ({ userId, body }) => reorderTasks(userId!, body.ids),
);
