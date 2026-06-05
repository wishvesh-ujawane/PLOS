import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { resetPasswordSchema } from "@/lib/validations/auth";
import { createSessionCookie } from "@/lib/auth-cookie";

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

/**
 * POST /api/auth/reset-password
 * Step 2 of the direct-reset flow.
 * Body: { email, password } - no token required.
 * Hashes the new password, saves it, invalidates all existing sessions,
 * and issues a fresh session cookie so the user is immediately signed in.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_payload",
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return fail(404, "user_not_found", "No account found for that email");
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    await prisma.session.deleteMany({ where: { userId: user.id } });
  } catch (err) {
    return fail(500, "db_error", `Could not reset password: ${(err as Error).message}`);
  }

  const res = NextResponse.json({ ok: true, userId: user.id });
  try {
    await createSessionCookie(req, res, user.id);
  } catch (err) {
    return fail(500, "db_error", `Could not create session: ${(err as Error).message}`);
  }
  return res;
}
