import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { nudgeListQuerySchema } from "@/lib/validations/nudge";

// Reads the session cookie via requireUserId() — inherently dynamic.
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const { kind, includeDismissed } = nudgeListQuerySchema.parse({
      kind: searchParams.get("kind") || undefined,
      includeDismissed: searchParams.get("includeDismissed") || undefined,
    });

    const now = new Date();
    const items = await prisma.nudge.findMany({
      where: {
        userId,
        ...(kind ? { kind } : {}),
        ...(includeDismissed ? {} : { dismissedAt: null }),
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
      take: 50,
    });
    return NextResponse.json(items);
  } catch (err) {
    return toErrorResponse(err);
  }
}
