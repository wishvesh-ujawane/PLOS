import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { newRequestId } from "@/lib/ids";
import { consumeRateLimit, rateLimitKey } from "@/server/auth/rate-limit";
import { clientInfo } from "@/server/auth/require";

/**
 * GET /api/status — deploy smoke check (API §7.20). Public, so it returns no
 * personal or configuration data: only the build version and database health.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const requestId = newRequestId();
  const headers = { "Cache-Control": "no-store", "X-Request-Id": requestId };
  const version = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
  try {
    await consumeRateLimit({
      key: rateLimitKey("status:ip", { hash: clientInfo(req).ip }),
      limit: 60,
      windowSeconds: 60,
    });
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, data: { version, db: "up" } }, { headers });
  } catch (err) {
    if (err instanceof AppError && err.code === "RATE_LIMITED") {
      return NextResponse.json(
        { ok: false, error: { code: err.code, message: err.message, requestId } },
        {
          status: 429,
          headers: { ...headers, "Retry-After": String(err.retryAfterSeconds ?? 60) },
        },
      );
    }
    return NextResponse.json(
      { ok: false, data: { version, db: "down" } },
      { status: 503, headers },
    );
  }
}
