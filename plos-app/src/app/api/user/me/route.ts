import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { userUpdateSchema } from "@/lib/validations/user";

/**
 * GET  /api/user/me   →  current user profile (no passwordHash)
 * PATCH /api/user/me  →  update firstName / lastName / name / image
 */
export async function GET() {
  try {
    const userId = await requireUserId();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        emailVerified: true,
        workMode: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json(user);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = userUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.firstName !== undefined) updateData.firstName = data.firstName;
    if (data.lastName !== undefined) updateData.lastName = data.lastName;
    if (data.name !== undefined) updateData.name = data.name;
    if (data.image !== undefined) updateData.image = data.image;

    // If first/last changed but explicit `name` not supplied, recompose it.
    if (
      (data.firstName !== undefined || data.lastName !== undefined) &&
      data.name === undefined
    ) {
      const current = await prisma.user.findUnique({
        where: { id: userId },
        select: { firstName: true, lastName: true },
      });
      const f = data.firstName ?? current?.firstName ?? "";
      const l = data.lastName ?? current?.lastName ?? "";
      const composed = `${f} ${l}`.trim();
      if (composed) updateData.name = composed;
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        email: true,
        name: true,
        firstName: true,
        lastName: true,
        image: true,
        workMode: true,
      },
    });
    return NextResponse.json(user);
  } catch (err) {
    return toErrorResponse(err);
  }
}
