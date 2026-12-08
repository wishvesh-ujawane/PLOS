import { defineRoute } from "@/lib/http";
import { habitLogBodySchema, habitLogParamsSchema } from "@/lib/validations/habit";
import { markDone, markUndone } from "@/server/habits/service";

/** PUT /api/habits/:id/logs/:date — mark done (repeat-safe) (API §7.6). */
export const PUT = defineRoute(
  { auth: "session", params: habitLogParamsSchema, body: habitLogBodySchema },
  async ({ userId, params, body }) => markDone(userId!, params.id, params.date, body.note),
);

/** DELETE /api/habits/:id/logs/:date — mark not done (repeat-safe). */
export const DELETE = defineRoute(
  { auth: "session", params: habitLogParamsSchema },
  async ({ userId, params }) => markUndone(userId!, params.id, params.date),
);
