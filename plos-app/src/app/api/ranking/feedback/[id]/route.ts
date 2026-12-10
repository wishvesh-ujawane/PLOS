import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/task";
import { removeFeedback } from "@/server/ranking/feedback";

/** DELETE /api/ranking/feedback/:id — undo a snooze or "not relevant" (API §7.5). */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => removeFeedback(userId!, params.id),
);
