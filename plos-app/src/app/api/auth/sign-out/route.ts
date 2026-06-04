import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { clearSessionCookie, readSessionCookie } from "@/lib/auth-cookie";

export async function POST(req: NextRequest) {
  const token = readSessionCookie(req);
  if (token) {
    try {
      await prisma.session.deleteMany({ where: { sessionToken: token } });
    } catch {
      /* ignore — cookie will still be cleared */
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(req, res);
  return res;
}
