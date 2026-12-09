import { defineRoute } from "@/lib/http";
import { memoryParamsSchema } from "@/lib/validations/memory";
import { rejectMemory } from "@/server/memory/service";

/** POST /api/memories/:id/reject: reject a proposal, or "Never remember this" (FR-MEM-02). */
export const POST = defineRoute(
  { auth: "session", params: memoryParamsSchema },
  async ({ userId, params }) => rejectMemory(userId!, params.id),
);
