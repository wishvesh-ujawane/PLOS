import { defineRoute } from "@/lib/http";
import { revisionParamsSchema } from "@/lib/validations/profile";
import { restoreRevision } from "@/server/profile/service";

/** POST …/revisions/:revisionId/restore — undo to an earlier version (FR-PRF-04). */
export const POST = defineRoute(
  { auth: "session", params: revisionParamsSchema },
  async ({ userId, params }) => restoreRevision(userId!, params.id, params.revisionId),
);
