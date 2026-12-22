import { defineRoute } from "@/lib/http";
import { visionReorderSchema } from "@/lib/validations/focus";
import { reorderVisions } from "@/server/focus/service";

/**
 * POST /api/visions/reorder — `{ ids }` in their new order (API §7.4).
 * No `Idempotency-Key`: the response holds signed image URLs.
 */
export const POST = defineRoute(
  { auth: "session", body: visionReorderSchema, idempotent: false },
  async ({ userId, body }) => reorderVisions(userId!, body.ids),
);
