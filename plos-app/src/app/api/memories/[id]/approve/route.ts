import { defineRoute } from "@/lib/http";
import { memoryParamsSchema } from "@/lib/validations/memory";
import { approveMemory } from "@/server/memory/service";

/** POST /api/memories/:id/approve: a pending memory becomes ACTIVE. */
export const POST = defineRoute(
  { auth: "session", params: memoryParamsSchema },
  async ({ userId, params }) => approveMemory(userId!, params.id),
);
