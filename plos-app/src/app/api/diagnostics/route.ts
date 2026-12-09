import { defineRoute } from "@/lib/http";
import { getDiagnostics } from "@/server/jobs/diagnostics";

/** GET /api/diagnostics: last tick, last backup, job failures, AI usage this month (API §7.2). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => getDiagnostics(userId!));
