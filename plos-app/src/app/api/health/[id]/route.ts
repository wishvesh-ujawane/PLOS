import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { healthLogUpdateSchema } from "@/lib/validations/health";

type Params = { params: Promise<{ id: string }> };

function parseDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

async function ensureOwned(userId: string, id: string) {
  const l = await prisma.healthLog.findUnique({ where: { id }, select: { userId: true } });
  if (!l) throw new HttpError(404, "Health log not found");
  if (l.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = healthLogUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.type !== undefined) updateData.type = data.type;
    if (data.date !== undefined) updateData.date = parseDay(data.date);
    if (data.value !== undefined) updateData.value = data.value;
    if (data.unit !== undefined) updateData.unit = data.unit || null;
    if (data.note !== undefined) updateData.note = data.note || null;

    const log = await prisma.healthLog.update({ where: { id }, data: updateData });
    return NextResponse.json(log);
  } catch (err) {
    return toErrorResponse(err);
  }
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
