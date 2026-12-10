import { defineRoute } from "@/lib/http";
import { profileImportSchema } from "@/lib/validations/onboarding";
import { importProfile } from "@/server/onboarding/profile";

// Up to two large AI calls (60 s each) plus the proposals.
export const maxDuration = 150;

/** POST /api/onboarding/profile: a profile markdown file → proposals in Approvals (API §7.19, FR-ONB-03). */
export const POST = defineRoute(
  {
    auth: "session",
    body: profileImportSchema,
    // API §11: AI-triggering endpoints share 20 calls an hour.
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ body, userId }) => importProfile(userId!, body),
);
