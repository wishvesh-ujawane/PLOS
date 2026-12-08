import { defineRoute } from "@/lib/http";
import { blockUpdateSchema, idParamsSchema } from "@/lib/validations/planning";
import { deleteBlock, updateBlock } from "@/server/planning/service";

/** PATCH /api/planning/blocks/:id — move, resize, edit, done (API §7.8). */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: blockUpdateSchema },
  async ({ userId, params, body }) => updateBlock(userId!, params.id, body),
);

/** DELETE /api/planning/blocks/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteBlock(userId!, params.id),
);
