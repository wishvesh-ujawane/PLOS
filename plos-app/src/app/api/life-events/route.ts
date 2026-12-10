import { defineRoute } from "@/lib/http";
import { lifeEventCreateSchema } from "@/lib/validations/profile";
import { createLifeEvent, listLifeEvents } from "@/server/profile/service";

/** GET /api/life-events (FR-PRF-06). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listLifeEvents(userId!));

/** POST /api/life-events */
export const POST = defineRoute(
  { auth: "session", body: lifeEventCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createLifeEvent(userId!, body),
);
