import { env } from "@/lib/env";
import { constantTimeEqual } from "@/lib/ids";
/**
 * Batch nudge generator for all users.
 *
 * Auth: `x-cron-secret` header must match `CRON_SECRET` env. No user session.
 *
 * Trigger sources:
 *   - Vercel Cron      (vercel.json)
 *   - Windows local    (scripts/cron/run-nudges.{bat,ps1})
 *   - Manual           (curl)
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { runNudgeDetectors } from "@/server/nudges/service";

const ACTIVITY_DAYS = 14; // only nudge users active in the last N days

export async function POST(req: NextRequest) {
  const secretHeader = req.headers.get("x-cron-secret");
  const expected = env.CRON_SECRET;
  if (!expected) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server" },
      { status: 500 },
    );
  }
  if (!secretHeader || !constantTimeEqual(secretHeader, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const since = new Date(Date.now() - ACTIVITY_DAYS * 86400_000);
  const users = await prisma.user.findMany({
    where: { updatedAt: { gt: since } },
    select: { id: true },
  });

  let totalCreated = 0;
  let totalSkipped = 0;
  let userErrors = 0;

  for (const u of users) {
    try {
      const r = await runNudgeDetectors(u.id);
      totalCreated += r.created;
      totalSkipped += r.updated;
    } catch (err) {
      userErrors++;
      console.error(`[cron/nudges] user ${u.id} failed:`, err);
    }
  }

  return NextResponse.json({
    users: users.length,
    created: totalCreated,
    skipped: totalSkipped,
    errors: userErrors,
  });
}
