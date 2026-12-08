import { defineRoute } from "@/lib/http";
import { feedbackCreateSchema } from "@/lib/validations/task";
import { addFeedback } from "@/server/ranking/feedback";

/** POST /api/ranking/feedback — snooze or "not relevant" (API §7.5). */
export const POST = defineRoute(
  { auth: "session", body: feedbackCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => addFeedback(userId!, body),
);
