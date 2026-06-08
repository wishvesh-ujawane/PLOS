/**
 * PATCH  /api/ai/memory/:id   → update content/kind/salience/pinned/expiry
 * DELETE /api/ai/memory/:id   → hard delete
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { memoryUpdateSchema } from "@/lib/validations/memory";

async function ensureOwned(id: string, userId: string) {
  const owned = await prisma.aiMemory.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!owned) throw new HttpError(404, "Memory not found");
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    await ensureOwned(id, userId);

    const body = await req.json();
    const data = memoryUpdateSchema.parse(body);

    const memory = await prisma.aiMemory.update({
      where: { id },
      data: {
        ...(data.kind !== undefined && { kind: data.kind }),
        ...(data.content !== undefined && { content: data.content }),
        ...(data.salience !== undefined && { salience: data.salience }),
        ...(data.pinned !== undefined && { pinned: data.pinned }),
        ...(data.expiresAt !== undefined && {
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        }),
      },
    });

    return NextResponse.json({ memory });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    await ensureOwned(id, userId);

    await prisma.aiMemory.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
