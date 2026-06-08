/**
 * GET  /api/ai/sessions          → list user's sessions (most recent first)
 * POST /api/ai/sessions          → create empty session
 *
 * Tenant: requireUserId().
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { prisma } from "@/lib/db";
import { sessionCreateSchema } from "@/lib/validations/chat";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("archived") === "true";

    const sessions = await prisma.chatSession.findMany({
      where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: 200,
      select: {
        id: true,
        title: true,
        persona: true,
        pinned: true,
        archivedAt: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true } },
      },
    });

    return NextResponse.json({ sessions });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json().catch(() => ({}));
    const { title, persona } = sessionCreateSchema.parse(body);

    const session = await prisma.chatSession.create({
      data: {
        userId,
        title: title ?? "New chat",
        persona,
      },
    });

    return NextResponse.json({ session });
  } catch (err) {
    return toErrorResponse(err);
  }
}
