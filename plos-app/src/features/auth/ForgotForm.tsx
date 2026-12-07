"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { AuthNotice } from "./AuthCard";
import { AuthField } from "./AuthField";
import { postAuth } from "./post-auth";

/** Request a reset link. The answer is the same whether or not the account exists. */
export function ForgotForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setNotice(null);
    if (!email) {
      setError("Enter your email address.");
      event.currentTarget.querySelector<HTMLInputElement>("[name=email]")?.focus();
      return;
    }
    setError(undefined);
    setBusy(true);
    const result = await postAuth<null>("/api/auth/forgot", { email });
    setBusy(false);
    if (result.ok) setSent(true);
    else if (result.fields.email) setError(result.fields.email);
    else setNotice(result.message);
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <AuthNotice tone="success">
          If an account exists for that email, a reset link is on its way. The link works once and
          expires in 30 minutes.
        </AuthNotice>
        <p className="text-center text-sm">
          <Link
            href="/login"
            className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {notice ? <AuthNotice tone="error">{notice}</AuthNotice> : null}
      <AuthField
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        error={error}
        required
      />
      <Button type="submit" disabled={busy} className="h-11 w-full">
        {busy ? "Sending…" : "Send reset link"}
      </Button>
      <p className="text-center text-sm">
        <Link
          href="/login"
          className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
