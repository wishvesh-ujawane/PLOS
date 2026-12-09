import { defineRoute } from "@/lib/http";
import { checkupUpdateSchema, idParamsSchema } from "@/lib/validations/health";
import { deleteCheckup, updateCheckup } from "@/server/health/checkups";

/** PATCH /api/checkups/:id */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: checkupUpdateSchema },
  async ({ userId, params, body }) => updateCheckup(userId!, params.id, body),
);

/** DELETE /api/checkups/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteCheckup(userId!, params.id),
);
