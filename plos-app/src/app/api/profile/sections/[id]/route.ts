import { defineRoute } from "@/lib/http";
import { idParamsSchema, sectionUpdateSchema } from "@/lib/validations/profile";
import { updateSection } from "@/server/profile/service";

/** PATCH /api/profile/sections/:id — the owner's summary or notes; 409 when stale. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: sectionUpdateSchema },
  async ({ userId, params, body }) => updateSection(userId!, params.id, body),
);
