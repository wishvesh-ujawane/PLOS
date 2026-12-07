"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

type Step = "email" | "password";

export function ForgotPasswordClient() {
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
      const data = (await r.json()) as {
        ok?: boolean;
        userFound?: boolean;
        message?: string;
        error?: string;
      };
      if (!r.ok) {
        setEmailError(data.error ?? data.message ?? "Something went wrong. Try again.");
        return;
      }
      if (!data.userFound) {
        setEmailError("No account found for that email address.");
        return;
      }
      setStep("password");
    } catch (err) {
      setEmailError((err as Error).message);
    } finally {
      setEmailBusy(false);
    }
  }

  async function onResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResetError(null);
    if (password.length < 8) {
      setResetError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setResetError("Passwords do not match");
      return;
    }
    setResetBusy(true);
    try {
      const r = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok) {
        setResetError(data.error ?? data.message ?? "Could not update password. Try again.");
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setResetError((err as Error).message);
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        {step === "email" && (
          <>
            <CardHeader>
              <CardTitle className="text-base">Forgot password</CardTitle>
              <CardDescription>Enter the email address for your account.</CardDescription>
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
                  {emailBusy ? "Checking..." : "Continue"}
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
                  {resetBusy ? "Saving..." : "Save new password"}
                </Button>
                <div className="text-center text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("email");
                      setPassword("");
                      setConfirm("");
                      setResetError(null);
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Use a different email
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
