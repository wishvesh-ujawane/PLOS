import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/finance";
import { deleteAlias } from "@/server/finance/categories";

/** DELETE /api/finance/aliases/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteAlias(userId!, params.id),
);
