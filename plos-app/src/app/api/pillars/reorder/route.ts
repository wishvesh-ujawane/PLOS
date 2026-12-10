import { defineRoute } from "@/lib/http";
import { pillarReorderSchema } from "@/lib/validations/pillar";
import { reorderPillars } from "@/server/pillars/service";

/** POST /api/pillars/reorder — `{ ids }` in the new order (API §7.3). */
export const POST = defineRoute(
  { auth: "session", body: pillarReorderSchema },
  async ({ userId, body }) => reorderPillars(userId!, body.ids),
);
