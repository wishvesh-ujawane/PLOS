import { defineRoute } from "@/lib/http";
import { sessionParamsSchema, sessionUpdateSchema } from "@/lib/validations/chat";
import { deleteSession, updateSession } from "@/server/chat/service";

/** PATCH /api/chat/sessions/:id: rename, persona, pin, archive. */
export const PATCH = defineRoute(
  { auth: "session", params: sessionParamsSchema, body: sessionUpdateSchema },
  async ({ userId, params, body }) => updateSession(userId!, params.id, body),
);

/** DELETE /api/chat/sessions/:id */
export const DELETE = defineRoute(
  { auth: "session", params: sessionParamsSchema },
  async ({ userId, params }) => deleteSession(userId!, params.id),
);
