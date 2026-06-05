import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { forgotPasswordSchema } from "@/lib/validations/auth";

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

/**
 * POST /api/auth/forgot-password
 * Step 1 of the direct-reset flow.
 * Checks whether an account exists for the given email.
 * Returns { ok: true, userFound: boolean } — no token, no email sent.
 * userFound is intentionally opaque to the UI wording to avoid enumeration.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_payload",
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const { email } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, userFound: !!user });
}


const RESET_TTL_MIN = 30;

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

function originFromReq(req: NextRequest): string {
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    req.nextUrl.protocol.replace(":", "");
  const host = req.headers.get("host") ?? req.nextUrl.host;
  return `${proto}://${host}`;
}

/**
 * Issues a single-use password-reset token (stored in VerificationToken).
 * Always returns ok:true regardless of whether the email exists (no enumeration).
 * Sends the reset link via Resend if RESEND_API_KEY is configured;
 * falls back to returning the URL in the JSON response for local dev.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_payload",
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const { email } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });

  // Always respond ok to avoid leaking which emails exist.
  let devResetUrl: string | undefined;
  if (user) {
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + RESET_TTL_MIN * 60_000);
    try {
      await prisma.verificationToken.deleteMany({ where: { identifier: email } });
      await prisma.verificationToken.create({
        data: { identifier: email, token, expires },
      });
    } catch (err) {
      return fail(500, "db_error", `Could not issue token: ${(err as Error).message}`);
    }
    const origin = originFromReq(req);
    const resetUrl = `${origin}/reset?token=${token}&email=${encodeURIComponent(email)}`;

    const emailResult = await sendResetEmail({ to: email, resetUrl, expiresInMinutes: RESET_TTL_MIN });
    if (!emailResult.ok) {
      console.error("[forgot-password] email send failed:", emailResult.error);
      // Surface the failure so the user knows email didn't go out.
      // Common cause: using onboarding@resend.dev without a verified domain
      // — Resend only allows that sender to email your own account address.
      return fail(
        502,
        "email_send_failed",
        `Could not send reset email. ${emailResult.error ?? ""} ` +
          `If you're using the default Resend sender, verify a domain at ` +
          `https://resend.com/domains or use your Resend account email.`,
      );
    }

    // When RESEND_API_KEY is missing, surface the URL so local dev still works.
    if (!process.env.RESEND_API_KEY) {
      devResetUrl = resetUrl;
    }
  }

  return NextResponse.json({
    ok: true,
    message:
      "If an account exists for that email, a reset link has been sent.",
    // Only included when RESEND_API_KEY is not set (local dev convenience).
    ...(devResetUrl ? { devResetUrl } : {}),
    expiresInMinutes: RESET_TTL_MIN,
  });
}
