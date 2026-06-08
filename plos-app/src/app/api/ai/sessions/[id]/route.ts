/**
 * GET    /api/ai/sessions/:id    → full session with messages
 * PATCH  /api/ai/sessions/:id    → rename / pin / archive
 * DELETE /api/ai/sessions/:id    → hard delete (cascades to messages)
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { sessionUpdateSchema } from "@/lib/validations/chat";

async function ensureOwned(id: string, userId: string) {
  const session = await prisma.chatSession.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!session) throw new HttpError(404, "Session not found");
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    await ensureOwned(id, userId);

    const session = await prisma.chatSession.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            role: true,
            content: true,
            provider: true,
            model: true,
            errorCode: true,
            actionsJson: true,
            createdAt: true,
          },
        },
      },
    });

    return NextResponse.json({ session });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    await ensureOwned(id, userId);

    const body = await req.json();
    const { title, pinned, archived } = sessionUpdateSchema.parse(body);

    const session = await prisma.chatSession.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(pinned !== undefined && { pinned }),
        ...(archived !== undefined && { archivedAt: archived ? new Date() : null }),
      },
    });

    return NextResponse.json({ session });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    await ensureOwned(id, userId);

    await prisma.chatSession.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
