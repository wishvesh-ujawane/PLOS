import { defineRoute } from "@/lib/http";
import { noteParamsSchema, noteReviewSchema } from "@/lib/validations/note";
import { reviewNote } from "@/server/notes/service";

/** POST /api/notes/:id/review — what happened with a decision (API §7.6b). */
export const POST = defineRoute(
  { auth: "session", params: noteParamsSchema, body: noteReviewSchema },
  async ({ userId, params, body }) => reviewNote(userId!, params.id, body),
);
