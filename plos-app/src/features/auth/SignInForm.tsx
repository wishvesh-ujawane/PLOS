"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { AuthNotice } from "./AuthCard";
import { AuthField } from "./AuthField";
import { postAuth } from "./post-auth";

type Mode = "sign-in" | "sign-up";
type Fields = Partial<Record<"email" | "password" | "firstName" | "lastName", string>>;

const PASSWORD_HINT = "At least 12 characters. Avoid common passwords.";

/**
 * Sign-in form, with a sign-up tab only while PLOS has no owner (ARCHITECTURE
 * §7.5 #2). `callbackUrl` is sanitised again by the server (#20).
 */
export function SignInForm({
  allowSignUp,
  callbackUrl,
}: {
  allowSignUp: boolean;
  callbackUrl?: string;
}) {
  const [mode, setMode] = useState<Mode>(allowSignUp ? "sign-up" : "sign-in");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});
  const form = useRef<HTMLFormElement>(null);

  function focusFirstError(fields: Fields) {
    const first = (["firstName", "lastName", "email", "password"] as const).find((f) => fields[f]);
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const local: Fields = {};
    if (!email) local.email = "Enter your email address.";
    if (!password) local.password = "Enter your password.";
    setNotice(null);
    setErrors(local);
    if (Object.keys(local).length) return focusFirstError(local);

    setBusy(true);
    const result =
      mode === "sign-in"
        ? await postAuth<{ redirectTo: string }>("/api/auth/sign-in", {
            email,
            password,
            ...(callbackUrl ? { callbackUrl } : {}),
          })
        : await postAuth<{ redirectTo: string }>("/api/auth/sign-up", {
            email,
            password,
            ...(String(data.get("firstName") ?? "").trim()
              ? { firstName: String(data.get("firstName")).trim() }
              : {}),
            ...(String(data.get("lastName") ?? "").trim()
              ? { lastName: String(data.get("lastName")).trim() }
              : {}),
          });
    if (result.ok) {
      window.location.assign(result.data.redirectTo);
      return;
    }
    setBusy(false);
    setErrors(result.fields);
    if (Object.keys(result.fields).length) focusFirstError(result.fields);
    else setNotice(result.message);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setErrors({});
    setNotice(null);
  }

  return (
    <div className="space-y-4">
      {allowSignUp ? (
        <div
          role="tablist"
          aria-label="Account"
          className="grid grid-cols-2 gap-1 rounded-md bg-surface-sunken p-1"
        >
          {(["sign-up", "sign-in"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mode === tab}
              onClick={() => switchMode(tab)}
              className={`min-h-10 rounded-sm text-sm font-medium ${
                mode === tab ? "bg-surface text-ink shadow-xs" : "text-ink-muted hover:text-ink"
              }`}
            >
              {tab === "sign-in" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>
      ) : null}

      {notice ? <AuthNotice tone="error">{notice}</AuthNotice> : null}

      <form ref={form} onSubmit={onSubmit} noValidate className="space-y-4">
        {mode === "sign-up" ? (
          <div className="grid grid-cols-2 gap-3">
            <AuthField
              name="firstName"
              label="First name (optional)"
              autoComplete="given-name"
              error={errors.firstName}
            />
            <AuthField
              name="lastName"
              label="Last name (optional)"
              autoComplete="family-name"
              error={errors.lastName}
            />
          </div>
        ) : null}
        <AuthField
          name="email"
          type="email"
          label="Email"
          autoComplete={mode === "sign-in" ? "username" : "email"}
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          error={errors.email}
          required
        />
        <AuthField
          name="password"
          type="password"
          label="Password"
          hint={mode === "sign-up" ? PASSWORD_HINT : undefined}
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          error={errors.password}
          required
        />
        <Button type="submit" disabled={busy} className="h-11 w-full">
          {mode === "sign-in"
            ? busy
              ? "Signing in…"
              : "Sign in"
            : busy
              ? "Creating account…"
              : "Create account"}
        </Button>
      </form>

      {mode === "sign-in" ? (
        <p className="text-center text-sm">
          <Link
            href="/forgot"
            className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Forgot password?
          </Link>
        </p>
      ) : null}
    </div>
  );
}
