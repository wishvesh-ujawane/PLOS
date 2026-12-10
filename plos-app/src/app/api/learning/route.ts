import { defineRoute } from "@/lib/http";
import { learningCreateSchema, learningQuerySchema } from "@/lib/validations/learning";
import { createLearning, listLearning } from "@/server/learning/service";

/** GET /api/learning — with exam and voucher countdowns (API §7.14). */
export const GET = defineRoute(
  { auth: "session", query: learningQuerySchema },
  async ({ userId, query }) =>
    listLearning(userId!, {
      status: query.status,
      pillarId: query.pillarId,
      includeArchived: query.includeArchived === "true",
    }),
);

/** POST /api/learning */
export const POST = defineRoute(
  { auth: "session", body: learningCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createLearning(userId!, body),
);
