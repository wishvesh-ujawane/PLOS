import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { HttpError, toErrorResponse } from "@/lib/api";
import { signInSchema } from "@/lib/validations/auth";
import { createSessionCookie } from "@/lib/auth-cookie";

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }

    const { email, password } = signInSchema.parse(body);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      throw new HttpError(401, "Invalid email or password");
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new HttpError(401, "Invalid email or password");
    }

    const res = NextResponse.json({ ok: true, userId: user.id });
    await createSessionCookie(req, res, user.id);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
