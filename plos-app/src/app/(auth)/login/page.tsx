"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";

type ApiError = { ok: false; code: string; message: string };

async function parseError(r: Response): Promise<string> {
  try {
    const data = (await r.clone().json()) as Partial<ApiError> & { error?: string };
    if (data?.message) return data.message;
    if (data?.error) return data.error;
  } catch {
    /* not JSON */
  }
  try {
    const text = await r.text();
    if (text) return `${r.status} ${r.statusText}: ${text.slice(0, 200)}`;
  } catch {
    /* ignore */
  }
  return `${r.status} ${r.statusText || "Request failed"}`;
}

function describeNetworkError(err: unknown): string {
  const msg = (err as Error)?.message ?? String(err);
  if (/failed to fetch|networkerror/i.test(msg)) {
    return "Network error — server unreachable. Is the dev server running and the port public?";
  }
  return msg;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <LoginInner />
    </Suspense>
  );
}

function LoginInner() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("test");
  const [password, setPassword] = useState("test123");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const search = useSearchParams();

  useEffect(() => {
    const reason = search.get("reason");
    if (!reason) return;
    const map: Record<string, string> = {
      no_session: "Your session expired. Please sign in again.",
      auth_error: "Authentication check failed. Please sign in again.",
      db_error: "Database error while loading your profile. Try again.",
      user_missing: "Account not found. Sign in again to recreate it.",
    };
    setError(map[reason] ?? `Sign in required (${reason}).`);
  }, [search]);

  function setErr(msg: string) {
    setError(msg);
    toast.error(msg);
  }

  function readEmail(): string {
    return (inputRef.current?.value ?? email).trim();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const value = readEmail();
    if (!value) {
      setErr("Enter an email first");
      return;
    }
    setBusy(true);
    try {
      const res = await signIn("nodemailer", {
        email: value,
        redirect: false,
        callbackUrl: "/dashboard",
      });
      if (res?.error) {
        setErr(
          "Could not send sign-in link. RESEND_API_KEY is likely missing — use the dev login below instead.",
        );
        return;
      }
      window.location.href = "/verify";
    } catch (err) {
      setErr(`Magic-link failed: ${describeNetworkError(err)}`);
    } finally {
      setBusy(false);
    }
  }

  async function onDevLogin() {
    setError(null);
    const value = readEmail();
    if (!value) {
      setErr("Enter an email first");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/dev/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      if (!r.ok) {
        setErr(`Dev login failed: ${await parseError(r)}`);
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setErr(`Dev login error: ${describeNetworkError(err)}`);
    } finally {
      setBusy(false);
    }
  }

  async function onCredentialsLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setErr("Username and password are required");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/dev/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!r.ok) {
        setErr(await parseError(r));
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      setErr(`Sign-in error: ${describeNetworkError(err)}`);
    } finally {
      setBusy(false);
    }
  }

  const isDev = process.env.NODE_ENV !== "production";

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Welcome to PLOS</CardTitle>
          <CardDescription>
            Your second brain. Sign in with a magic link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <div
              role="alert"
              className="mb-3 flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive"
            >
              <span className="leading-snug">{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="shrink-0 opacity-70 hover:opacity-100"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-3">
            <Input
              ref={inputRef}
              type="email"
              name="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              autoComplete="email"
            />
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Sending…" : "Send magic link"}
            </Button>
            {isDev && (
              <>
                <div className="relative my-2 text-center text-[10px] uppercase tracking-wider text-muted-foreground">
                  <span className="bg-card px-2">Dev only</span>
                  <div className="absolute inset-x-0 top-1/2 -z-10 h-px bg-border" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={onDevLogin}
                  disabled={busy}
                >
                  Skip email & sign in
                </Button>
              </>
            )}
          </form>

          {isDev && (
            <form
              onSubmit={onCredentialsLogin}
              className="mt-4 space-y-2 border-t border-border pt-4"
            >
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Username / password (dev)
              </div>
              <Input
                type="text"
                placeholder="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
              />
              <Input
                type="password"
                placeholder="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                disabled={busy}
              >
                {busy ? "Signing in…" : "Sign in with username"}
              </Button>
              <p className="text-[10px] text-muted-foreground">
                Default: <code>test</code> / <code>test123</code>
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
