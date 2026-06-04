"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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

type ApiError = { ok: false; code: string; message: string };
type Mode = "signin" | "signup";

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
    return "Network error — server unreachable.";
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
  const search = useSearchParams();
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");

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

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setErr("Email and password are required");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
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

  async function onSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password) {
      setErr("All fields are required");
      return;
    }
    if (password.length < 8) {
      setErr("Password must be at least 8 characters");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          password,
        }),
      });
      if (!r.ok) {
        setErr(await parseError(r));
        return;
      }
      toast.success("Account created");
      window.location.href = "/dashboard";
    } catch (err) {
      setErr(`Sign-up error: ${describeNetworkError(err)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Welcome to PLOS</CardTitle>
          <CardDescription>
            {mode === "signin"
              ? "Sign in with your email and password."
              : "Create your account to get started."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-md border border-border p-1 text-xs">
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`rounded-sm px-2 py-1.5 transition ${
                mode === "signin"
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`rounded-sm px-2 py-1.5 transition ${
                mode === "signup"
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sign up
            </button>
          </div>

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

          {mode === "signin" ? (
            <form onSubmit={onSignIn} className="space-y-3">
              <Input
                type="email"
                name="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
              />
              <Input
                type="password"
                name="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? "Signing in…" : "Sign in"}
              </Button>
              <div className="text-center text-xs">
                <Link
                  href="/forgot"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Forgot password?
                </Link>
              </div>
            </form>
          ) : (
            <form onSubmit={onSignUp} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="text"
                  placeholder="First name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  autoComplete="given-name"
                />
                <Input
                  type="text"
                  placeholder="Last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                  autoComplete="family-name"
                />
              </div>
              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
              <Input
                type="password"
                placeholder="Password (min. 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                minLength={8}
              />
              <Button type="submit" disabled={busy} className="w-full">
                {busy ? "Creating account…" : "Create account"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
