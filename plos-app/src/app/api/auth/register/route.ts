import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { registerSchema } from "@/lib/validations/auth";
import { createSessionCookie } from "@/lib/auth-cookie";

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "invalid_json", "Request body must be valid JSON");
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_payload",
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const { firstName, lastName, email, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return fail(409, "email_taken", "An account with that email already exists");
  }

  const passwordHash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        email,
        firstName,
        lastName,
        name: `${firstName} ${lastName}`.trim(),
        passwordHash,
        emailVerified: new Date(),
      },
    });
  } catch (err) {
    return fail(500, "db_error", `Database error: ${(err as Error).message}`);
  }

  const res = NextResponse.json({ ok: true, userId: user.id });
  try {
    await createSessionCookie(req, res, user.id);
  } catch (err) {
    return fail(500, "db_error", `Could not create session: ${(err as Error).message}`);
  }
  return res;
}
