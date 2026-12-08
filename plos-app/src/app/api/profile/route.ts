import { defineRoute } from "@/lib/http";
import { getProfile } from "@/server/profile/service";

/** GET /api/profile — sections with facts, plus life events (PRD §7.21). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getProfile(userId!));
