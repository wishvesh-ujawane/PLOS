import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { forgotPasswordSchema } from "@/lib/validations/auth";

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

/**
 * POST /api/auth/forgot-password
 * Step 1 of the direct-reset flow.
 * Checks whether an account exists for the given email.
 * Returns { ok: true, userFound: boolean } — no token, no email sent.
 * userFound is intentionally opaque to the UI wording to avoid enumeration.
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

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, userFound: !!user });
}
