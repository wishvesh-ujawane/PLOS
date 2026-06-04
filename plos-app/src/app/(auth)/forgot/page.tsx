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
import { toast } from "sonner";

type ApiResponse = {
  ok: boolean;
  message?: string;
  resetUrl?: string;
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
    if (!result?.resetUrl) return;
    try {
      await navigator.clipboard.writeText(result.resetUrl);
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
              {result.resetUrl ? (
                <>
                  <p>
                    Email is not yet configured, so here is your link
                    {result.expiresInMinutes
                      ? ` (expires in ${result.expiresInMinutes} min)`
                      : ""}
                    :
                  </p>
                  <div className="break-all rounded-md border border-border bg-muted/40 p-2 font-mono text-[11px]">
                    {result.resetUrl}
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="secondary" className="flex-1" onClick={copyLink}>
                      Copy link
                    </Button>
                    <a
                      href={result.resetUrl}
                      className="inline-flex flex-1 items-center justify-center rounded-md bg-primary px-3 py-2 text-xs text-primary-foreground hover:opacity-90"
                    >
                      Open
                    </a>
                  </div>
                </>
              ) : (
                <p>If that email is registered, a reset link has been generated.</p>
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
