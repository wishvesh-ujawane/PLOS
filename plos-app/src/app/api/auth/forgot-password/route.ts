import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, toErrorResponse } from "@/lib/api";
import { requireAdminResetSecret } from "@/lib/auth-admin";
import { forgotPasswordSchema } from "@/lib/validations/auth";

/**
 * POST /api/auth/forgot-password
 * Step 1 of the direct-reset flow.
 * Checks whether an account exists for the given email.
 * Returns { ok: true, userFound: boolean } - no token, no email sent.
 *
 * Open in local dev / test (ADL #13). In production (ADL #36) the request
 * MUST present `Authorization: Bearer <RESET_SECRET>` — prevents account
 * enumeration on the public deploy.
 */
export async function POST(req: NextRequest) {
  try {
    requireAdminResetSecret(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }

    const { email } = forgotPasswordSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    return NextResponse.json({ ok: true, userFound: !!user });
  } catch (err) {
    return toErrorResponse(err);
  }
}
