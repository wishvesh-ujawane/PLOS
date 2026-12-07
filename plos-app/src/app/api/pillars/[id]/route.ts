import { defineRoute } from "@/lib/http";
import { pillarParamsSchema, pillarUpdateSchema } from "@/lib/validations/pillar";
import { updatePillar } from "@/server/pillars/service";

/** PATCH /api/pillars/:id — rename, icon or status text (API §7.3). */
export const PATCH = defineRoute(
  { auth: "session", params: pillarParamsSchema, body: pillarUpdateSchema },
  async ({ userId, params, body }) => updatePillar(userId!, params.id, body),
);
