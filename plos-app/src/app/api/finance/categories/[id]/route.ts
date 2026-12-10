import { defineRoute } from "@/lib/http";
import { categoryUpdateSchema, idParamsSchema } from "@/lib/validations/finance";
import { updateCategory } from "@/server/finance/categories";

/** PATCH /api/finance/categories/:id: a class change re-classifies category-classed rows. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: categoryUpdateSchema },
  async ({ userId, params, body }) => updateCategory(userId!, params.id, body),
);
