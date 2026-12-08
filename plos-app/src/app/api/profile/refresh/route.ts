import { defineRoute } from "@/lib/http";
import { refreshProfile } from "@/server/profile/service";

/** POST /api/profile/refresh — the AI rewrite arrives in Phase 10 (FR-PRF-03). */
export const POST = defineRoute({ auth: "session", status: 202 }, async () => refreshProfile());
