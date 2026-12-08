import { defineRoute } from "@/lib/http";
import { templatesQuerySchema } from "@/lib/validations/planning";
import { listTemplateBlocks } from "@/server/planning/service";

/** GET /api/planning/templates — the routine (API §7.8, FR-PLN-02). */
export const GET = defineRoute(
  { auth: "session", query: templatesQuerySchema },
  async ({ userId, query }) => listTemplateBlocks(userId!, query.workMode),
);
