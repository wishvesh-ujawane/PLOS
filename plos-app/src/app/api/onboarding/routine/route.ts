import { defineRoute } from "@/lib/http";
import { routineSchema } from "@/lib/validations/onboarding";
import { saveRoutine } from "@/server/onboarding/service";

/** POST /api/onboarding/routine: wake, work and side-project hours → weekday templates; quiet hours (API §7.19). */
export const POST = defineRoute(
  { auth: "session", body: routineSchema },
  async ({ body, userId }) => saveRoutine(userId!, body),
);
