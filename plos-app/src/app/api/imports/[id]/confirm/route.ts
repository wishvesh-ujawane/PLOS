import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/finance";
import { confirmImport } from "@/server/imports/service";

/** POST /api/imports/:id/confirm: apply the import, all or nothing (API §7.11). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => confirmImport(userId!, params.id),
);
