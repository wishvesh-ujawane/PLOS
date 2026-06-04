import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * DEV-ONLY username/password login. Hardcoded credentials for fast local testing.
 *
 * POST /api/dev/credentials { username, password }
 *   → if username === "test" && password === "test123":
 *     upserts user test@plos.dev, creates Session row, sets auth cookie, 200.
 *   → otherwise 401.
 *
 * Returns 404 in production. Do NOT enable in prod.
 */

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const SESSION_DAYS = 30;
const DEV_USERNAME = "test";
const DEV_PASSWORD = "test123";
const DEV_EMAIL = "test@plos.dev";

function useSecureCookies(): boolean {
  const url = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "";
  return url.startsWith("https://");
}

function cookieName(secure: boolean) {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  let username: string;
  let password: string;
  try {
    const body = await req.json();
    ({ username, password } = schema.parse(body));
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  if (username !== DEV_USERNAME || password !== DEV_PASSWORD) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }

  const user = await prisma.user.upsert({
    where: { email: DEV_EMAIL },
    create: { email: DEV_EMAIL, name: DEV_USERNAME, emailVerified: new Date() },
    update: { emailVerified: new Date() },
  });

  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);

  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  });

  const res = NextResponse.json({ ok: true, userId: user.id });
  const secure = useSecureCookies();
  res.cookies.set(cookieName(secure), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires,
  });
  return res;
}
