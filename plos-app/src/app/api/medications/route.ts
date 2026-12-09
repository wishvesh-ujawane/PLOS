import { defineRoute } from "@/lib/http";
import { medicationCreateSchema } from "@/lib/validations/health";
import { createMedication, listMedications } from "@/server/health/medicines";

/** GET /api/medications: active first (API §7.13). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listMedications(userId!));

/** POST /api/medications */
export const POST = defineRoute(
  { auth: "session", body: medicationCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createMedication(userId!, body),
);
