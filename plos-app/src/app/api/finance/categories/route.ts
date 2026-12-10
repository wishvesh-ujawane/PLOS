import { defineRoute } from "@/lib/http";
import { categoryCreateSchema } from "@/lib/validations/finance";
import { createCategory, listCategories } from "@/server/finance/categories";

/** GET /api/finance/categories (API §7.10) */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listCategories(userId!));

/** POST /api/finance/categories */
export const POST = defineRoute(
  { auth: "session", body: categoryCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createCategory(userId!, body),
);
