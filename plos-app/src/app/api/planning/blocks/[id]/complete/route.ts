import { defineRoute } from "@/lib/http";
import { idParamsSchema } from "@/lib/validations/planning";
import { completeBlock } from "@/server/planning/service";

/** POST /api/planning/blocks/:id/complete — also completes a linked task (FR-PLN-05). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => completeBlock(userId!, params.id),
);
