import { defineRoute } from "@/lib/http";
import { completeOnboarding } from "@/server/onboarding/service";

/** POST /api/onboarding/complete: mark onboarding done (API §7.2). */
export const POST = defineRoute({ auth: "session" }, async ({ userId }) =>
  completeOnboarding(userId!),
);
