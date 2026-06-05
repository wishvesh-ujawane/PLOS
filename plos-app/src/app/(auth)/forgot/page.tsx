"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

type Step = "email" | "password";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>("email");

  // Step 1 state
  const [email, setEmail] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Step 2 state
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // ─── Step 1: verify account ───────────────────────────────────────────────

  async function onEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmailError(null);
    if (!email.trim()) {
      setEmailError("Enter your email address");
      return;
    }
    setEmailBusy(true);
    try {
      const r = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await r.json()) as { ok: boolean; userFound?: boolean; message?: string };
      if (!r.ok) {
        setEmailError(data.message ?? "Something went wrong. Try again.");
        return;
      }
      if (!data.userFound) {
        // Generic wording — don't reveal whether email is registered
        setEmailError("No account found for that email address.");
        return;
      }
      // Account confirmed — move to password step
      setStep("password");
    } catch (err) {
      setEmailError((err as Error).message);
    } finally {
      setEmailBusy(false);
    }
  }

  // ─── Step 2: set new password ─────────────────────────────────────────────

  async function onResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);
    if (password.length < 8) {
      setResetError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setResetError("Passwords don't match");
      return;
    }
    setResetBusy(true);
    try {
      const r = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await r.json()) as { ok: boolean; message?: string };
      if (!r.ok) {
        setResetError(data.message ?? "Could not update password. Try again.");
        return;
      }
      // Session cookie is set by the API — redirect straight to the app
      window.location.href = "/dashboard";
    } catch (err) {
      setResetError((err as Error).message);
    } finally {
      setResetBusy(false);
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">

        {/* ── Step 1: email ── */}
        {step === "email" && (
          <>
            <CardHeader>
              <CardTitle className="text-base">Forgot password</CardTitle>
              <CardDescription>
                Enter the email address for your account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {emailError && (
                <div
                  role="alert"
                  className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive"
                >
                  {emailError}
                </div>
              )}
              <form onSubmit={onEmailSubmit} className="space-y-3">
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  autoComplete="email"
                />
                <Button type="submit" disabled={emailBusy} className="w-full">
                  {emailBusy ? "Checking…" : "Continue"}
                </Button>
                <div className="text-center text-xs">
                  <Link href="/login" className="text-muted-foreground hover:text-foreground">
                    Back to sign in
                  </Link>
                </div>
              </form>
            </CardContent>
          </>
        )}

        {/* ── Step 2: new password ── */}
        {step === "password" && (
          <>
            <CardHeader>
              <CardTitle className="text-base">Set new password</CardTitle>
              <CardDescription>
                Choose a new password for <span className="font-medium">{email}</span>.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {resetError && (
                <div
                  role="alert"
                  className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive"
                >
                  {resetError}
                </div>
              )}
              <form onSubmit={onResetSubmit} className="space-y-3">
                <Input
                  type="password"
                  placeholder="New password (min. 8 characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoFocus
                  autoComplete="new-password"
                  minLength={8}
                />
                <Input
                  type="password"
                  placeholder="Confirm new password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  autoComplete="new-password"
                />
                <Button type="submit" disabled={resetBusy} className="w-full">
                  {resetBusy ? "Saving…" : "Save new password"}
                </Button>
                <div className="text-center text-xs">
                  <button
                    type="button"
                    onClick={() => { setStep("email"); setPassword(""); setConfirm(""); setResetError(null); }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    ← Use a different email
                  </button>
                </div>
              </form>
            </CardContent>
          </>
        )}

      </Card>
    </main>
  );
}


type ApiResponse = {
  ok: boolean;
  message?: string;
  /** Only present in dev when RESEND_API_KEY is not set */
  devResetUrl?: string;
  expiresInMinutes?: number;
};

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiResponse | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (!email.trim()) {
      setError("Enter your email first");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await r.json()) as ApiResponse & { code?: string };
      if (!r.ok) {
        setError(data.message ?? "Request failed");
        return;
      }
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!result?.devResetUrl) return;
    try {
      await navigator.clipboard.writeText(result.devResetUrl);
      toast.success("Link copied to clipboard");
    } catch {
      toast.error("Could not copy — select the link manually");
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Forgot password</CardTitle>
          <CardDescription>
            Enter your email and we’ll generate a reset link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          {!result && (
            <form onSubmit={onSubmit} className="space-y-3">
              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
              />
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? "Generating…" : "Generate reset link"}
              </Button>
              <div className="text-center text-xs">
                <Link href="/login" className="text-muted-foreground hover:text-foreground">
                  Back to sign in
                </Link>
              </div>
            </form>
          )}

          {result && (
            <div className="space-y-3 text-xs">
              <p className="text-muted-foreground">{result.message}</p>
              {result.devResetUrl ? (
                <>
                  <p>
                    <span className="font-medium text-yellow-600">Dev mode</span> — email not configured.
                    Your reset link{result.expiresInMinutes
                      ? ` (expires in ${result.expiresInMinutes} min)`
                      : ""}:
                  </p>
                  <div className="break-all rounded-md border border-border bg-muted/40 p-2 font-mono text-[11px]">
                    {result.devResetUrl}
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="secondary" className="flex-1" onClick={copyLink}>
                      Copy link
                    </Button>
                    <a
                      href={result.devResetUrl}
                      className="inline-flex flex-1 items-center justify-center rounded-md bg-primary px-3 py-2 text-xs text-primary-foreground hover:opacity-90"
                    >
                      Open
                    </a>
                  </div>
                </>
              ) : (
                <p>Check your email for the reset link.</p>
              )}
              <div className="pt-2 text-center">
                <Link href="/login" className="text-muted-foreground hover:text-foreground">
                  Back to sign in
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
