import { redirect } from "next/navigation";
import { safeRedirectPath } from "@/lib/redirect";
import { AuthCard, AuthNotice } from "@/features/auth/AuthCard";
import { SignInForm } from "@/features/auth/SignInForm";
import { getPageSession } from "@/server/auth/require";
import { signUpOpen } from "@/server/auth/service";

export const metadata = { title: "Sign in · PLOS" };

const REASONS: Record<string, string> = {
  expired: "Your session ended. Sign in again to continue.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = typeof params.callbackUrl === "string" ? params.callbackUrl : undefined;
  if (await getPageSession()) redirect(safeRedirectPath(callbackUrl));

  const reason = typeof params.reason === "string" ? REASONS[params.reason] : undefined;
  const allowSignUp = await signUpOpen();

  return (
    <AuthCard
      title={allowSignUp ? "Set up PLOS" : "Sign in"}
      description={
        allowSignUp
          ? "Create the owner account. Only one account can be created."
          : "Use your email and password."
      }
      banner={reason ? <AuthNotice tone="info">{reason}</AuthNotice> : undefined}
    >
      <SignInForm allowSignUp={allowSignUp} callbackUrl={callbackUrl} />
    </AuthCard>
  );
}
