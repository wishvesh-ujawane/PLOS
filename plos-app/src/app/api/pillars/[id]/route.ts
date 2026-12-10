import { defineRoute } from "@/lib/http";
import { pillarParamsSchema, pillarUpdateSchema } from "@/lib/validations/pillar";
import { getPillarDetail } from "@/server/pillars/detail";
import { updatePillar } from "@/server/pillars/service";

/** GET /api/pillars/:key — pillar detail by `PillarKey`, e.g. HEALTH (API §7.3). */
export const GET = defineRoute(
  { auth: "session", params: pillarParamsSchema },
  async ({ userId, params }) => getPillarDetail(userId!, params.id.toUpperCase()),
);

/** PATCH /api/pillars/:id — rename, icon or status text (API §7.3). */
export const PATCH = defineRoute(
  { auth: "session", params: pillarParamsSchema, body: pillarUpdateSchema },
  async ({ userId, params, body }) => updatePillar(userId!, params.id, body),
);
