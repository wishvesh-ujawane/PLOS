import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { workModeUpdateSchema } from "@/lib/validations/user";

/**
 * GET   /api/user/work-mode  →  { workMode }
 * PATCH /api/user/work-mode { workMode }  →  { ok: true, workMode }
 */
export async function GET() {
  try {
    const userId = await requireUserId();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { workMode: true },
    });
    return NextResponse.json({ workMode: user?.workMode ?? "WFH" });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const { workMode } = workModeUpdateSchema.parse(body);
    const user = await prisma.user.update({
      where: { id: userId },
      data: { workMode },
      select: { workMode: true },
    });
    return NextResponse.json({ ok: true, workMode: user.workMode });
  } catch (err) {
    return toErrorResponse(err);
  }
}
