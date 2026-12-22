import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/finance";
import { undoImport } from "@/server/imports/service";

/** POST /api/imports/:id/undo: take back an applied Finance Clarity import (API §7.11). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => undoImport(userId!, params.id),
);
