import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { planAcceptRequestSchema } from "@/lib/validations/planner";

export const dynamic = "force-dynamic";

function parseDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * POST /api/daily-plan/ai-accept
 *
 * Persists the user-approved subset of an AI day plan.
 *
 * Behaviour, in one transaction:
 *   1. If clearOverlappingAi (default true) — delete any existing
 *      TimeBlock for this user+date where source IN (AI, TEMPLATE)
 *      that overlaps any accepted block window. MANUAL / CALENDAR
 *      / locked blocks are NEVER touched.
 *   2. Insert the accepted blocks with source = "AI".
 *
 * Re-validates non-overlap with surviving immovable blocks before
 * inserting; rejects with 409 if any accepted block now collides
 * with a manual/locked block (e.g. the user added a manual block
 * between propose and accept).
 *
 * Body: PlanAcceptRequest
 * Returns: { created: number, deleted: number }
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = planAcceptRequestSchema.parse(body);
    const date = parseDay(data.date);

    // Sanity: blocks must not overlap each other.
    const sortedAccepted = [...data.blocks].sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < sortedAccepted.length; i++) {
      if (sortedAccepted[i].startMin < sortedAccepted[i - 1].endMin) {
        return toErrorResponse(
          new HttpError(422, `Accepted blocks overlap: "${sortedAccepted[i - 1].title}" vs "${sortedAccepted[i].title}".`),
        );
      }
    }

    // Re-check against current immovable blocks (manual / locked / calendar).
    const currentImmovable = await prisma.timeBlock.findMany({
      where: {
        userId,
        date,
        OR: [
          { locked: true },
          { source: "MANUAL" },
          { source: "CALENDAR" },
        ],
      },
      select: { id: true, startMin: true, endMin: true, title: true, source: true, locked: true },
    });
    for (const acc of sortedAccepted) {
      const hit = currentImmovable.find(
        (m) => acc.startMin < m.endMin && acc.endMin > m.startMin,
      );
      if (hit) {
        return toErrorResponse(
          new HttpError(
            409,
            `"${acc.title}" overlaps your ${hit.locked ? "locked" : hit.source === "MANUAL" ? "manual" : "calendar"} block "${hit.title}". Re-run "AI plan my day" to refresh the proposal.`,
          ),
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      let deleted = 0;
      if (data.clearOverlappingAi) {
        // Build OR conditions per accepted window.
        const overlaps = sortedAccepted.map((b) => ({
          startMin: { lt: b.endMin },
          endMin: { gt: b.startMin },
        }));
        const del = await tx.timeBlock.deleteMany({
          where: {
            userId,
            date,
            source: { in: ["AI", "TEMPLATE"] },
            locked: false, // belt-and-braces: never delete a locked block
            OR: overlaps,
          },
        });
        deleted = del.count;
      }

      const created = await tx.timeBlock.createMany({
        data: sortedAccepted.map((b) => ({
          userId,
          date,
          title: b.title,
          startMin: b.startMin,
          endMin: b.endMin,
          kind: b.kind,
          notes: b.reason ? `AI: ${b.reason}` : null,
          flex: b.flex,
          locked: b.locked,
          source: "AI" as const,
          taskId: b.taskId ?? null,
          projectId: b.projectId ?? null,
          habitId: b.habitId ?? null,
        })),
      });

      return { deleted, created: created.count };
    });

    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
