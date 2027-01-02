import { defineRoute } from "@/lib/http";
import { memoryParamsSchema } from "@/lib/validations/memory";
import { confirmMemory } from "@/server/memory/detail";

/** POST /api/memories/:id/confirm: "Still true" (FR-MEM-04). */
export const POST = defineRoute(
  { auth: "session", params: memoryParamsSchema },
  async ({ userId, params }) => confirmMemory(userId!, params.id),
);
