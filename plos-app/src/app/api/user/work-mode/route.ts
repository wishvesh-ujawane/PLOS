import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const Body = z.object({
  workMode: z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  await prisma.user.update({
    where: { id: session.user.id },
    data: { workMode: parsed.data.workMode },
  });
  return NextResponse.json({ ok: true });
}
