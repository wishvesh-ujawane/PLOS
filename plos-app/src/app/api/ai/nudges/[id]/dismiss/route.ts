import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const existing = await prisma.nudge.findFirst({ where: { id, userId } });
    if (!existing) throw new HttpError(404, "Nudge not found");
    const updated = await prisma.nudge.update({
      where: { id },
      data: { dismissedAt: new Date() },
    });
    return NextResponse.json(updated);
  } catch (err) {
    return toErrorResponse(err);
  }
}
