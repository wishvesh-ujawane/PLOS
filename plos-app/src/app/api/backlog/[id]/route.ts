import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { backlogUpdateSchema } from "@/lib/validations/backlog";
import type { BacklogStatus, Priority } from "@/generated/prisma/client";

type Params = { params: Promise<{ id: string }> };

/** Another user's item is reported as missing, so its existence isn't revealed (API §2.2). */
async function ensureOwned(userId: string, id: string) {
  const it = await prisma.backlogItem.findFirst({
    where: { id, userId },
    select: { status: true },
  });
  if (!it) throw new HttpError(404, "Backlog item not found");
  return it;
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const prev = await ensureOwned(userId, id);
    const body = await req.json();
    const data = backlogUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.area !== undefined) updateData.area = data.area;
    if (data.priority !== undefined) updateData.priority = data.priority as Priority;
    if (data.status !== undefined) {
      updateData.status = data.status as BacklogStatus;
      // Stamp transition timestamps
      const now = new Date();
      if (data.status === "PICKED" && prev.status !== "PICKED") updateData.pickedAt = now;
      if (data.status === "SHIPPED" && prev.status !== "SHIPPED") updateData.shippedAt = now;
    }

    const item = await prisma.backlogItem.update({
      where: { id },
      data: updateData,
    });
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
    await prisma.backlogItem.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
