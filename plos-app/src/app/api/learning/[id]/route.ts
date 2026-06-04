import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { learningUpdateSchema } from "@/lib/validations/learning";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const l = await prisma.learningItem.findUnique({ where: { id }, select: { userId: true } });
  if (!l) throw new HttpError(404, "Learning item not found");
  if (l.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = learningUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.status !== undefined) {
      updateData.status = data.status;
      if (data.status === "COMPLETED") {
        updateData.completedAt = new Date();
        updateData.progress = 100;
      }
    }
    if (data.provider !== undefined) updateData.provider = data.provider || null;
    if (data.url !== undefined) updateData.url = data.url || null;
    if (data.notes !== undefined) updateData.notes = data.notes || null;
    if (data.progress !== undefined) updateData.progress = data.progress;
    if (data.totalUnits !== undefined) updateData.totalUnits = data.totalUnits;
    if (data.doneUnits !== undefined) updateData.doneUnits = data.doneUnits;
    if (data.level !== undefined) updateData.level = data.level || null;
    if (data.archived !== undefined) updateData.archivedAt = data.archived ? new Date() : null;

    const item = await prisma.learningItem.update({ where: { id }, data: updateData });
    return NextResponse.json(item);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.learningItem.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
