import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/finance";
import { discardImport, getImport } from "@/server/imports/service";

/** GET /api/imports/:id: the current preview (API §7.11). */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => getImport(userId!, params.id),
);

/** DELETE /api/imports/:id: discard a preview. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => discardImport(userId!, params.id),
);
