import { defineRoute } from "@/lib/http";
import { listPillars } from "@/server/pillars/service";

/** GET /api/pillars — all 8 pillars in the owner's order (API §7.3). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listPillars(userId!));
