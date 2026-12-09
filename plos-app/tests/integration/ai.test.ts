import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { buildContext } from "@/server/ai/context";
import { complete } from "@/server/ai/gateway";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { ensureSections } from "@/server/profile/service";

/** Phase 10 AI foundations (ARCHITECTURE §9) against a real database, fake provider only. */
let userId = "";

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.aiUsage.deleteMany();
  userId = (await prisma.user.create({ data: { email: "ai@example.test", passwordHash: "x" } })).id;
  await ensureDefaultPillars(prisma, userId);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.aiUsage.deleteMany();
  await prisma.$disconnect();
});

describe("gateway usage (10.1)", () => {
  it("writes one ai_usage row per call with counts only, kept after account deletion", async () => {
    await complete({
      feature: "chat",
      size: "large",
      messages: [{ role: "user", content: "My salary is ₹1,00,000" }],
      userId,
    });
    const rows = await prisma.aiUsage.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId, feature: "chat", model: "fake-large", outcome: "OK" });
    expect(JSON.stringify(rows[0])).not.toContain("salary");
    await prisma.user.delete({ where: { id: userId } });
    expect(await prisma.aiUsage.findFirst()).toMatchObject({ userId: null });
  });
});

describe("context builder (10.3)", () => {
  it("includes the essentials and profile, and Health only for health features", async () => {
    await prisma.pillar.updateMany({ where: { userId, key: "CAREER" }, data: { score: 7 } });
    await prisma.focus.create({
      data: {
        userId,
        text: "Ship the side project",
        startDate: new Date("2026-12-01"),
        endDate: new Date("2027-02-28"),
      },
    });
    await ensureSections(userId);
    const health = await prisma.pillar.findFirstOrThrow({ where: { userId, key: "HEALTH" } });
    await prisma.profileSection.updateMany({
      where: { userId, pillarId: health.id },
      data: { ownerNotes: "Recovering from a knee injury" },
    });
    await prisma.profileSection.updateMany({
      where: { userId, key: "BASICS" },
      data: { summary: "Works from the office on weekdays." },
    });

    const now = new Date("2026-12-09T07:30:00Z");
    const text = await buildContext(userId, { feature: "chat", now });
    expect(text).toContain("(2026-12-09), 1:00 PM IST");
    expect(text).toContain("90-day focus (until 2027-02-28): Ship the side project");
    expect(text).toMatch(/Career 7/);
    expect(text).toContain("Basics: Works from the office on weekdays.");
    expect(text).not.toContain("knee");

    const healthText = await buildContext(userId, {
      feature: "profile_refresh",
      includeHealth: true,
      now,
    });
    expect(healthText).toContain("Health (owner's notes): Recovering from a knee injury");
  });
});
