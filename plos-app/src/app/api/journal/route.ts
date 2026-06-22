import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { journalUpsertSchema } from "@/lib/validations/journal";

// Reads the session cookie via requireUserId() — inherently dynamic.
export const dynamic = "force-dynamic";

function parseDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date");
    const q = searchParams.get("q");

    if (date) {
      const entry = await prisma.journal.findUnique({
        where: { userId_date: { userId, date: parseDay(date) } },
      });
      return NextResponse.json(entry);
    }

    const where: Record<string, unknown> = { userId };
    if (q) {
      where.contentText = { contains: q, mode: "insensitive" };
    }
    const entries = await prisma.journal.findMany({
      where,
      orderBy: { date: "desc" },
      take: 60,
      select: {
        id: true,
        date: true,
        mood: true,
        contentText: true,
        updatedAt: true,
      },
    });
    return NextResponse.json(entries);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = journalUpsertSchema.parse(body);
    const date = parseDay(data.date);

    const contentText = data.contentText ?? "";
    const contentJson =
      data.contentJson ??
      ({
        type: "doc",
        content: contentText
          .split("\n")
          .map((line) => ({
            type: "paragraph",
            content: line.length > 0 ? [{ type: "text", text: line }] : [],
          })),
      } as const);

    const entry = await prisma.journal.upsert({
      where: { userId_date: { userId, date } },
      create: {
        userId,
        date,
        mood: data.mood ?? null,
        contentText,
        contentJson: contentJson as object,
      },
      update: {
        mood: data.mood ?? null,
        contentText,
        contentJson: contentJson as object,
      },
    });
    return NextResponse.json(entry);
  } catch (err) {
    return toErrorResponse(err);
  }
}
