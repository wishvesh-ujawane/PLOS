import { NextRequest, type NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as pillarGet } from "@/app/api/pillars/[id]/route";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { createSession } from "@/server/auth/session";
import type { PillarDetailDto } from "@/server/pillars/detail";
import { ensureDefaultPillars } from "@/server/pillars/defaults";

/** IMPLEMENTATION-PLAN 8.5: pillar detail (API §7.3, PRD FR-PIL-03). */
const ORIGIN = "http://localhost:3000";
let userId = "";
let token = "";
let otherToken = "";
const today = todayIst();

const get = async (key: string, as?: "other") => {
  const res = await (
    pillarGet as (
      req: NextRequest,
      ctx: { params: Promise<Record<string, string>> },
    ) => Promise<NextResponse>
  )(
    new NextRequest(`${ORIGIN}/api/pillars/${key}`, {
      headers: { origin: ORIGIN, cookie: `plos_session=${as ? otherToken : token}` },
    }),
    { params: Promise.resolve({ id: key }) },
  );
  return { status: res.status, json: (await res.json()) as { data: PillarDetailDto } };
};

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "pillar@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
  await ensureDefaultPillars(prisma, userId);
  const other = await prisma.user.create({
    data: { email: "pillar2@example.test", passwordHash: "x" },
  });
  otherToken = (await createSession(other.id, "vitest")).token;
  await ensureDefaultPillars(prisma, other.id);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/pillars/:key", () => {
  it("returns the pillar's signals, goals, habits and open tasks", async () => {
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.task.createMany({
      data: [
        {
          userId,
          title: "Book a checkup",
          pillarId: health.id,
          dueDate: toDbDate(addDays(today, -2)),
        },
        { userId, title: "Buy shoes", pillarId: health.id },
        { userId, title: "Other pillar", dueDate: toDbDate(addDays(today, -2)) },
      ],
    });
    await prisma.habit.create({ data: { userId, title: "Walk", pillarId: health.id } });
    await prisma.goal.create({
      data: {
        userId,
        title: "Run 10k",
        pillarId: health.id,
        targetDate: toDbDate(addDays(today, -1)),
        createdAt: new Date(Date.now() - 30 * 86_400_000),
      },
    });

    const res = await get("health");
    expect(res.status).toBe(200);
    const d = res.json.data;
    expect(d.pillar.key).toBe("HEALTH");
    expect(d.openTasks.map((t) => t.title)).toEqual(["Book a checkup", "Buy shoes"]);
    expect(d.openTasks[0]!.isOverdue).toBe(true);
    expect(d.habits.map((h) => h.title)).toEqual(["Walk"]);
    expect(d.goals.map((g) => g.title)).toEqual(["Run 10k"]);
    expect(d.signals.map((s) => s.text)).toEqual(["1 overdue task", "Run 10k: off track"]);
    expect(d.scoreHistory).toEqual([]);
  });

  it("404s an unknown key and shows only the caller's own pillar", async () => {
    expect((await get("WEALTH")).status).toBe(404);
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.task.create({ data: { userId, title: "Mine", pillarId: health.id } });
    expect((await get("HEALTH", "other")).json.data.openTasks).toEqual([]);
  });
});
