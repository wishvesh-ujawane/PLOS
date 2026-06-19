/**
 * /forgot — server entry.
 *
 * Local dev / test → renders the existing client form (open direct-reset
 *                    flow per ADL #13).
 * Production       → renders a "contact admin" message (ADL #36).
 *
 * The gate runs server-side so the client bundle for the form never ships
 * to production users.
 */
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { isHostedProduction } from "@/lib/auth-admin";
import { ForgotPasswordClient } from "./ForgotPasswordClient";

export default function ForgotPasswordPage() {
  if (isHostedProduction()) {
    return <ContactAdmin />;
  }
  return <ForgotPasswordClient />;
}

function ContactAdmin() {
  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Need a password reset?</CardTitle>
          <CardDescription>
            This deploy disables self-service password reset for security.
            Contact the administrator to have your password reset manually.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Email the site owner with the address on your account and a request
            to reset. You will receive a temporary password to sign in with;
            you can change it from the Settings page after logging in.
          </p>
          <div className="pt-2 text-center text-xs">
            <Link
              href="/login"
              className="text-muted-foreground hover:text-foreground"
            >
              Back to sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
