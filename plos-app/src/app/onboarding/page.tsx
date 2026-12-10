import { redirect } from "next/navigation";
import { OnboardingFlow } from "@/features/onboarding/OnboardingFlow";
import { getPageSession } from "@/server/auth/require";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up PLOS · PLOS" };

/** Full screen, outside the app shell (DESIGN §14.14). */
export default async function OnboardingPage() {
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  return <OnboardingFlow />;
}
