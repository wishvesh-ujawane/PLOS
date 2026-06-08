import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { HttpError, toErrorResponse } from "@/lib/api";
import { registerSchema } from "@/lib/validations/auth";
import { createSessionCookie } from "@/lib/auth-cookie";

export async function POST(req: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Request body must be valid JSON");
    }

    const { firstName, lastName, email, password } = registerSchema.parse(body);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new HttpError(409, "An account with that email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        firstName,
        lastName,
        name: `${firstName} ${lastName}`.trim(),
        passwordHash,
        emailVerified: new Date(),
      },
    });

    const res = NextResponse.json({ ok: true, userId: user.id });
    await createSessionCookie(req, res, user.id);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
