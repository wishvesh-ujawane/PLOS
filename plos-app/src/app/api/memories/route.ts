import { defineRoute, withMeta } from "@/lib/http";
import { memoriesQuerySchema, memoryCreateSchema } from "@/lib/validations/memory";
import { createMemory, listMemories } from "@/server/memory/service";

/** GET /api/memories: search and filter; pinned first, then newest (API §7.16). */
export const GET = defineRoute(
  { auth: "session", query: memoriesQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor } = await listMemories(userId!, query);
    return withMeta(items, { nextCursor });
  },
);

/** POST /api/memories: the owner adds a memory by hand (MANUAL, ACTIVE). */
export const POST = defineRoute(
  { auth: "session", body: memoryCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createMemory(userId!, body),
);
