import { defineRoute } from "@/lib/http";
import { visionCreateSchema } from "@/lib/validations/focus";
import { createVision, listVisions } from "@/server/focus/service";

/** GET /api/visions — the vision board with signed image URLs (API §7.4). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listVisions(userId!));

/**
 * POST /api/visions — an uploaded `imagePath` is checked before it's saved.
 * No `Idempotency-Key`: the response holds a signed image URL (API §3.6).
 */
export const POST = defineRoute(
  { auth: "session", body: visionCreateSchema, status: 201, idempotent: false },
  async ({ userId, body }) => createVision(userId!, body),
);
