import { defineRoute } from "@/lib/http";
import { idParamsSchema, visionUpdateSchema } from "@/lib/validations/focus";
import { deleteVision, updateVision } from "@/server/focus/service";

/** PATCH /api/visions/:id (API §7.4). No `Idempotency-Key`: the response holds a signed image URL. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: visionUpdateSchema, idempotent: false },
  async ({ userId, params, body }) => updateVision(userId!, params.id, body),
);

/** DELETE /api/visions/:id — also removes the image. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteVision(userId!, params.id),
);
