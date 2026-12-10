import { defineRoute } from "@/lib/http";
import { habitParamsSchema, habitUpdateSchema } from "@/lib/validations/habit";
import { deleteHabit, updateHabit } from "@/server/habits/service";

/** PATCH /api/habits/:id — edit, or archive with `{ archived: true }` (API §7.6). */
export const PATCH = defineRoute(
  { auth: "session", params: habitParamsSchema, body: habitUpdateSchema },
  async ({ userId, params, body }) => updateHabit(userId!, params.id, body),
);

/** DELETE /api/habits/:id — deletes its history too. */
export const DELETE = defineRoute(
  { auth: "session", params: habitParamsSchema },
  async ({ userId, params }) => deleteHabit(userId!, params.id),
);
