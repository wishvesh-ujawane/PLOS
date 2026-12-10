import { defineRoute } from "@/lib/http";
import { idParamsSchema, keyDateUpdateSchema } from "@/lib/validations/relations";
import { deleteKeyDate, updateKeyDate } from "@/server/relations/service";

/** PATCH /api/key-dates/:id (API §7.14). */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: keyDateUpdateSchema },
  async ({ userId, params, body }) => updateKeyDate(userId!, params.id, body),
);

/** DELETE /api/key-dates/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteKeyDate(userId!, params.id),
);
