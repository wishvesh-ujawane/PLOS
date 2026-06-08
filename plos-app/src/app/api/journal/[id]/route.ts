import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

const journalPatchSchema = z.object({
  mood: z.string().max(10).nullable().optional(),
  contentText: z.string().max(50_000).optional(),
  contentJson: z.unknown().optional(),
});

async function ensureOwned(userId: string, id: string) {
  const j = await prisma.journal.findUnique({ where: { id }, select: { userId: true } });
  if (!j) throw new HttpError(404, "Journal entry not found");
  if (j.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const data = journalPatchSchema.parse(await req.json());

    const updateData: Record<string, unknown> = {};
    if (data.mood !== undefined) updateData.mood = data.mood;
    if (data.contentText !== undefined) updateData.contentText = data.contentText;
    if (data.contentJson !== undefined) updateData.contentJson = data.contentJson as object;

    const entry = await prisma.journal.update({ where: { id }, data: updateData });
    return NextResponse.json(entry);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.journal.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
