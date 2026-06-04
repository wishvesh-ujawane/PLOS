import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/**
 * GET /api/ping
 * Infrastructure liveness + DB connectivity probe.
 * Suitable for uptime monitors (UptimeRobot, Better Stack, etc.).
 * Returns 200 when the DB is reachable, 503 when not.
 * No auth required — intentionally public.
 */
export async function GET() {
  const start = Date.now();
  let dbOk = false;
  let dbError: string | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (err) {
    dbError = (err as Error).message;
  }

  const latencyMs = Date.now() - start;
  const status = dbOk ? 200 : 503;

  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      db: dbOk ? "ok" : "unreachable",
      ...(dbError ? { dbError } : {}),
      latencyMs,
      timestamp: new Date().toISOString(),
    },
    { status },
  );
}
