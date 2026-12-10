import { defineRoute } from "@/lib/http";
import { visionReorderSchema } from "@/lib/validations/focus";
import { reorderVisions } from "@/server/focus/service";

/** POST /api/visions/reorder — `{ ids }` in their new order (API §7.4). */
export const POST = defineRoute(
  { auth: "session", body: visionReorderSchema },
  async ({ userId, body }) => reorderVisions(userId!, body.ids),
);
