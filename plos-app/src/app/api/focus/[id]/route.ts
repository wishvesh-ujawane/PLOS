import { defineRoute } from "@/lib/http";
import { focusUpdateSchema, idParamsSchema } from "@/lib/validations/focus";
import { updateFocus } from "@/server/focus/service";

/** PATCH /api/focus/:id — edit, complete or abandon (API §7.4). */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: focusUpdateSchema },
  async ({ userId, params, body }) => updateFocus(userId!, params.id, body),
);
