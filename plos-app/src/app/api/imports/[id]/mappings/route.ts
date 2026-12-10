import { defineRoute } from "@/lib/http";
import { idParamsSchema, mappingsBodySchema } from "@/lib/validations/finance";
import { applyMappings } from "@/server/imports/service";

/** PATCH /api/imports/:id/mappings: map source categories, then the recomputed preview. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: mappingsBodySchema },
  async ({ userId, params, body }) => applyMappings(userId!, params.id, body),
);
