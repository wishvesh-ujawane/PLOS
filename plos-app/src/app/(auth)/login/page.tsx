"use client";

import { useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("test");
  const [password, setPassword] = useState("test123");
  const inputRef = useRef<HTMLInputElement>(null);

  function readEmail(): string {
    return (inputRef.current?.value ?? email).trim();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = readEmail();
    if (!value) return;
    setBusy(true);
    try {
      const res = await signIn("nodemailer", {
        email: value,
        redirect: false,
        callbackUrl: "/dashboard",
      });
      if (res?.error) {
        toast.error("Could not send sign-in link. Check email config.");
      } else {
        window.location.href = "/verify";
      }
    } finally {
      setBusy(false);
    }
  }

  async function onDevLogin() {
    const value = readEmail();
    if (!value) {
      toast.error("Enter an email first");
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
        toast.error(`Dev login failed (${r.status})`);
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      toast.error(`Dev login error: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function onCredentialsLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch("/api/dev/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!r.ok) {
        toast.error(
          r.status === 401 ? "Invalid username or password" : `Login failed (${r.status})`,
        );
        return;
      }
      window.location.href = "/dashboard";
    } catch (err) {
      toast.error(`Login error: ${(err as Error).message}`);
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
            <form onSubmit={onCredentialsLogin} className="mt-4 space-y-2 border-t border-border pt-4">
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
              <Button type="submit" variant="secondary" className="w-full" disabled={busy}>
                Sign in with username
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
