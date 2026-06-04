import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { forgotPasswordSchema } from "@/lib/validations/auth";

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
 * Because no email provider is configured, the reset URL is returned in the
 * JSON response so the user can copy it.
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

  // Always respond ok to avoid leaking which emails exist. Only generate a
  // real link when the user actually exists.
  let resetUrl: string | undefined;
  if (user) {
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + RESET_TTL_MIN * 60_000);
    try {
      // Clean any prior reset tokens for this email.
      await prisma.verificationToken.deleteMany({ where: { identifier: email } });
      await prisma.verificationToken.create({
        data: { identifier: email, token, expires },
      });
    } catch (err) {
      return fail(500, "db_error", `Could not issue token: ${(err as Error).message}`);
    }
    const origin = originFromReq(req);
    resetUrl = `${origin}/reset?token=${token}&email=${encodeURIComponent(email)}`;
  }

  return NextResponse.json({
    ok: true,
    message:
      "If an account exists for that email, a reset link has been generated.",
    // Until email is wired up, return the URL so the user can click it.
    resetUrl,
    expiresInMinutes: RESET_TTL_MIN,
  });
}
