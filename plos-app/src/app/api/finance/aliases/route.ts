import { defineRoute } from "@/lib/http";
import { aliasCreateSchema } from "@/lib/validations/finance";
import { listAliases, upsertAlias } from "@/server/finance/categories";

/** GET /api/finance/aliases: saved source-name mappings (API §7.10). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listAliases(userId!));

/** POST /api/finance/aliases: map a source name (updates an existing mapping). */
export const POST = defineRoute(
  { auth: "session", body: aliasCreateSchema, status: 201 },
  async ({ userId, body }) => upsertAlias(userId!, body.sourceName, body.categoryId),
);
