import { defineRoute } from "@/lib/http";
import { memoryParamsSchema, memoryUpdateSchema } from "@/lib/validations/memory";
import { getMemory } from "@/server/memory/detail";
import { deleteMemory, updateMemory } from "@/server/memory/service";

/** GET /api/memories/:id: one memory with its past and the chats that used it. */
export const GET = defineRoute(
  { auth: "session", params: memoryParamsSchema },
  async ({ userId, params }) => getMemory(userId!, params.id),
);

/** PATCH /api/memories/:id: edit or pin. */
export const PATCH = defineRoute(
  { auth: "session", params: memoryParamsSchema, body: memoryUpdateSchema },
  async ({ userId, params, body }) => updateMemory(userId!, params.id, body),
);

/** DELETE /api/memories/:id: removes the row ("Never remember this" is reject). */
export const DELETE = defineRoute(
  { auth: "session", params: memoryParamsSchema },
  async ({ userId, params }) => deleteMemory(userId!, params.id),
);
