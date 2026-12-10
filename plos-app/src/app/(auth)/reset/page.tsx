import Link from "next/link";
import { AuthCard, AuthNotice } from "@/features/auth/AuthCard";
import { ResetForm } from "@/features/auth/ResetForm";

export const metadata = { title: "Set a new password · PLOS" };

export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await searchParams;
  return (
    <AuthCard title="Set a new password">
      {typeof token === "string" && token ? (
        <ResetForm token={token} />
      ) : (
        <AuthNotice tone="error">
          This link is incomplete.{" "}
          <Link href="/forgot" className="font-medium underline underline-offset-4">
            Request a new link
          </Link>
        </AuthNotice>
      )}
    </AuthCard>
  );
}
