import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const l = await prisma.healthLog.findUnique({ where: { id }, select: { userId: true } });
  if (!l) throw new HttpError(404, "Health log not found");
  if (l.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.healthLog.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
