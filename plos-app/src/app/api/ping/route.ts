import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * GET /api/ping
 * Infrastructure liveness + DB connectivity probe.
 * Suitable for uptime monitors (UptimeRobot, Better Stack, etc.).
 * Returns 200 when the DB is reachable, 503 when not.
 * No auth required — intentionally public, so it never returns error details
 * (the driver's message can name the host and database user, API §5).
 */
export async function GET() {
  const start = Date.now();
  let dbOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (err) {
    logger.error("ping_db_failed", { outcome: err instanceof Error ? err.name : typeof err });
  }

  const latencyMs = Date.now() - start;
  const status = dbOk ? 200 : 503;

  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      db: dbOk ? "ok" : "unreachable",
      latencyMs,
      timestamp: new Date().toISOString(),
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
