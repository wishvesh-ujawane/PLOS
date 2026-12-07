"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { AuthNotice } from "./AuthCard";
import { AuthField } from "./AuthField";
import { postAuth } from "./post-auth";

type Fields = Partial<Record<"password" | "confirm" | "token", string>>;

/** Set a new password from the emailed link (`/reset?token=…`). */
export function ResetForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Fields>({});
  const [notice, setNotice] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  function focus(field: keyof Fields) {
    form.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const confirm = String(data.get("confirm") ?? "");
    setNotice(null);
    if (password.length < 12) {
      setErrors({ password: "Use at least 12 characters." });
      return focus("password");
    }
    if (password !== confirm) {
      setErrors({ confirm: "The passwords don't match." });
      return focus("confirm");
    }
    setErrors({});
    setBusy(true);
    const result = await postAuth<{ redirectTo: string }>("/api/auth/reset", { token, password });
    if (result.ok) {
      window.location.assign(result.data.redirectTo);
      return;
    }
    setBusy(false);
    if (result.fields.token) setNotice(result.fields.token);
    else if (result.fields.password) {
      setErrors({ password: result.fields.password });
      focus("password");
    } else setNotice(result.message);
  }

  return (
    <form ref={form} onSubmit={onSubmit} noValidate className="space-y-4">
      {notice ? (
        <AuthNotice tone="error">
          {notice}{" "}
          <Link href="/forgot" className="font-medium underline underline-offset-4">
            Request a new link
          </Link>
        </AuthNotice>
      ) : null}
      <AuthField
        name="password"
        type="password"
        label="New password"
        hint="At least 12 characters. Avoid common passwords."
        autoComplete="new-password"
        error={errors.password}
        required
      />
      <AuthField
        name="confirm"
        type="password"
        label="Confirm new password"
        autoComplete="new-password"
        error={errors.confirm}
        required
      />
      <Button type="submit" disabled={busy} className="h-11 w-full">
        {busy ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
