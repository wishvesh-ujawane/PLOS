import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { HttpError, toErrorResponse } from "@/lib/api";
import { resetPasswordSchema } from "@/lib/validations/auth";
import { createSessionCookie } from "@/lib/auth-cookie";

/**
 * POST /api/auth/reset-password
 * Step 2 of the direct-reset flow.
 * Body: { email, password } - no token required.
 * Hashes the new password, saves it, invalidates all existing sessions,
 * and issues a fresh session cookie so the user is immediately signed in.
 */
export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }

    const { email, password } = resetPasswordSchema.parse(body);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new HttpError(404, "No account found for that email");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    await prisma.session.deleteMany({ where: { userId: user.id } });

    const res = NextResponse.json({ ok: true, userId: user.id });
    await createSessionCookie(req, res, user.id);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}