import { z } from "zod";
import { defineRoute } from "@/lib/http";
import { dateParamsSchema } from "@/lib/validations/planning";
import { replanProposal } from "@/server/planning/ai";

/** AI calls can take up to a minute each, with one retry for invalid output (ARCHITECTURE §9.2). */
export const maxDuration = 150;

/** POST /api/planning/days/:date/replan: AI proposal; 409 with overlaps; rule fill if the AI is down. */
export const POST = defineRoute(
  {
    auth: "session",
    params: dateParamsSchema,
    body: z.object({ scope: z.literal("DAY") }).strict(),
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => replanProposal(userId!, params.date),
);
