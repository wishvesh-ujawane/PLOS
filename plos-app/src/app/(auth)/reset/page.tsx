/**
 * /reset is no longer used — the password-reset flow is now inline on /forgot.
 * This redirect ensures old bookmarked /reset?token=... links degrade gracefully.
 */
import { redirect } from "next/navigation";

export default function ResetPasswordPage() {
  redirect("/forgot");
}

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

async function parseError(r: Response): Promise<string> {
  try {
    const data = (await r.clone().json()) as Partial<ApiError> & { error?: string };
    if (data?.message) return data.message;
    if (data?.error) return data.error;
  } catch {
    /* not JSON */
  }
  return `${r.status} ${r.statusText || "Request failed"}`;
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <ResetInner />
    </Suspense>
  );
}

function ResetInner() {
  const search = useSearchParams();
  const token = search.get("token") ?? "";
  const email = search.get("email") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setErr(msg: string) {
    setError(msg);
    toast.error(msg);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token || !email) {
      setErr("This reset link is incomplete. Request a new one.");
      return;
    }
    if (password.length < 8) {
      setErr("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      setErr("Passwords don’t match");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password }),
      });
      if (!r.ok) {
        setErr(await parseError(r));
        return;
      }
      toast.success("Password updated");
      window.location.href = "/dashboard";
    } catch (err) {
      setErr((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-base">Reset password</CardTitle>
          <CardDescription>
            {email
              ? `Set a new password for ${email}.`
              : "Set a new password for your account."}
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
          <form onSubmit={onSubmit} className="space-y-3">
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
              minLength={8}
            />
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Updating…" : "Update password"}
            </Button>
            <div className="text-center text-xs">
              <Link href="/login" className="text-muted-foreground hover:text-foreground">
                Back to sign in
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
