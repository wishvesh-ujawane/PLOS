import { defineRoute } from "@/lib/http";
import { idParamsSchema, lifeEventUpdateSchema } from "@/lib/validations/profile";
import { deleteLifeEvent, updateLifeEvent } from "@/server/profile/service";

/** PATCH /api/life-events/:id */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: lifeEventUpdateSchema },
  async ({ userId, params, body }) => updateLifeEvent(userId!, params.id, body),
);

/** DELETE /api/life-events/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteLifeEvent(userId!, params.id),
);
