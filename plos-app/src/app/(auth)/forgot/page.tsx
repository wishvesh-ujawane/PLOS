import { AuthCard } from "@/features/auth/AuthCard";
import { ForgotForm } from "@/features/auth/ForgotForm";

export const metadata = { title: "Reset password · PLOS" };

export default function ForgotPage() {
  return (
    <AuthCard
      title="Reset your password"
      description="Enter your email and we'll send you a link to set a new password."
    >
      <ForgotForm />
    </AuthCard>
  );
}
