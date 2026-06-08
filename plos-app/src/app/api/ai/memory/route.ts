/**
 * GET  /api/ai/memory          → list user's memories (pinned + salience + recent)
 * POST /api/ai/memory          → create memory manually
 */
import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { prisma } from "@/lib/db";
import { memoryCreateSchema } from "@/lib/validations/memory";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const kind = searchParams.get("kind");
    const q = searchParams.get("q")?.trim();

    const memories = await prisma.aiMemory.findMany({
      where: {
        userId,
        ...(kind && { kind: kind as "FACT" | "PREFERENCE" | "CONTEXT" | "GOAL" }),
        ...(q && { content: { contains: q, mode: "insensitive" as const } }),
      },
      orderBy: [
        { pinned: "desc" },
        { salience: "desc" },
        { updatedAt: "desc" },
      ],
      take: 500,
    });

    return NextResponse.json({ memories });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = memoryCreateSchema.parse(body);

    const memory = await prisma.aiMemory.create({
      data: {
        userId,
        kind: data.kind,
        content: data.content,
        salience: data.salience,
        source: data.source,
        sourceSessionId: data.sourceSessionId ?? null,
        pinned: data.pinned,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      },
    });

    return NextResponse.json({ memory });
  } catch (err) {
    return toErrorResponse(err);
  }
}
