import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { ideaCreateSchema } from "@/lib/validations/idea";
import type { Prisma } from "@/generated/prisma/client";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const tag = searchParams.get("tag");
    const q = searchParams.get("q");
    const includeArchived = searchParams.get("includeArchived") === "1";

    const where: Prisma.IdeaWhereInput = { userId };
    if (!includeArchived) where.archivedAt = null;
    if (tag) where.tags = { has: tag };
    if (q) where.content = { contains: q, mode: "insensitive" };

    const ideas = await prisma.idea.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json(ideas);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = ideaCreateSchema.parse(body);
    const idea = await prisma.idea.create({
      data: {
        userId,
        content: data.content,
        tags: data.tags ?? [],
      },
    });
    return NextResponse.json(idea, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
