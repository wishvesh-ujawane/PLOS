import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { signInSchema } from "@/lib/validations/auth";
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

  const parsed = signInSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      400,
      "invalid_payload",
      parsed.error.issues.map((i) => i.message).join("; "),
    );
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) {
    return fail(401, "invalid_credentials", "Invalid email or password");
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return fail(401, "invalid_credentials", "Invalid email or password");
  }

  const res = NextResponse.json({ ok: true, userId: user.id });
  try {
    await createSessionCookie(req, res, user.id);
  } catch (err) {
    return fail(500, "db_error", `Could not create session: ${(err as Error).message}`);
  }
  if (process.env.NODE_ENV !== "production") {
    // eslint-disable-next-line no-console
    console.log("[auth/sign-in] issued session", {
      userId: user.id,
      cookieHeaders: res.headers.get("set-cookie"),
      xfwdProto: req.headers.get("x-forwarded-proto"),
      host: req.headers.get("host"),
    });
  }
  return res;
}
