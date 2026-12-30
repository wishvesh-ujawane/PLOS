import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { runTick } from "@/server/jobs/runner";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { computeRanking, getRanking } from "@/server/ranking/service";

/** IMPLEMENTATION-PLAN 8.1–8.2: candidates from the modules, stored per day (PRD §8.3). */
let userId = "";
let otherId = "";
const today = todayIst();

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.jobRun.deleteMany();
  userId = (await prisma.user.create({ data: { email: "rank@example.test", passwordHash: "x" } }))
    .id;
  otherId = (await prisma.user.create({ data: { email: "rank2@example.test", passwordHash: "x" } }))
    .id;
  await ensureDefaultPillars(prisma, userId);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.jobRun.deleteMany();
  await prisma.$disconnect();
});

describe("ranking", () => {
  it("ranks open tasks, goal gaps and key dates, hiding done, snoozed and other users' items", async () => {
    const overdue = await prisma.task.create({
      data: { userId, title: "File taxes", priority: "P1", dueDate: toDbDate(addDays(today, -3)) },
    });
    const snoozed = await prisma.task.create({
      data: { userId, title: "Snoozed", priority: "P1", dueDate: toDbDate(today) },
    });
    await prisma.task.create({
      data: { userId, title: "Done", dueDate: toDbDate(today), completedAt: new Date() },
    });
    await prisma.task.create({
      data: { userId: otherId, title: "Not mine", priority: "P1", dueDate: toDbDate(today) },
    });
    const goal = await prisma.goal.create({
      data: {
        userId,
        title: "Save for a car",
        targetDate: toDbDate(addDays(today, -1)),
        progress: 10,
        createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      },
    });
    await prisma.keyDate.create({
      data: {
        userId,
        title: "Mum's birthday",
        date: toDbDate(addDays(today, 2)),
        repeatsYearly: false,
      },
    });
    await prisma.rankingFeedback.create({
      data: {
        userId,
        candidateKey: `task:${snoozed.id}`,
        kind: "SNOOZE",
        untilDate: toDbDate(addDays(today, 1)),
      },
    });

    const r = await computeRanking(userId, today);
    const all = [...r.doNow, ...r.today];
    expect(r.doNow[0]).toMatchObject({
      candidateKey: `task:${overdue.id}`,
      reason: "Overdue by 3 days · P1 priority",
      reasonSource: "RULE",
    });
    expect(all.map((i) => i.title)).toEqual(
      expect.arrayContaining(["File taxes", "Save for a car", "Mum's birthday"]),
    );
    expect(all.find((i) => i.refId === goal.id)?.reason).toBe("Goal is off track");
    expect(r.doNow.map((i) => i.kind)).not.toContain("GOAL_GAP");
    expect(all.map((i) => i.title)).not.toContain("Snoozed");
    expect(all.map((i) => i.title)).not.toContain("Done");
    expect(all.map((i) => i.title)).not.toContain("Not mine");
  });

  it("reuses the stored list until module data changes", async () => {
    await prisma.task.create({ data: { userId, title: "A", dueDate: toDbDate(today) } });
    const first = await getRanking(userId, today);
    const again = await getRanking(userId, today);
    expect(again.computedAt).toBe(first.computedAt);
    expect(await prisma.dailyRanking.count({ where: { userId } })).toBe(1);

    await new Promise((r) => setTimeout(r, 5));
    await prisma.task.create({
      data: { userId, title: "B", priority: "P1", dueDate: toDbDate(today) },
    });
    const changed = await getRanking(userId, today);
    expect(changed.computedAt).not.toBe(first.computedAt);
    expect(changed.doNow[0]!.title).toBe("B");
    expect(await prisma.dailyRanking.count({ where: { userId } })).toBe(1);
  });

  it("keeps an undated priority task on the list after its planned day has passed", async () => {
    await prisma.task.create({
      data: {
        userId,
        title: "Lapsed plan",
        priority: "P1",
        plannedFor: toDbDate(addDays(today, -2)),
      },
    });
    const r = await computeRanking(userId, today);
    expect([...r.doNow, ...r.today].map((i) => i.title)).toContain("Lapsed plan");
  });

  it("drops a deleted task from the stored list, and refreshes a list over an hour old", async () => {
    const gone = await prisma.task.create({
      data: { userId, title: "Deleted later", priority: "P1", dueDate: toDbDate(today) },
    });
    await prisma.task.create({ data: { userId, title: "Stays", dueDate: toDbDate(today) } });
    const first = await getRanking(userId, today);
    expect(first.doNow.map((i) => i.title)).toContain("Deleted later");

    await prisma.task.delete({ where: { id: gone.id } });
    const second = await getRanking(userId, today);
    expect(second.doNow.map((i) => i.title)).toContain("Stays");
    expect([...second.doNow, ...second.today].map((i) => i.refId)).not.toContain(gone.id);

    const later = new Date(new Date(second.computedAt).getTime() + 61 * 60 * 1000);
    expect((await getRanking(userId, today, later)).computedAt).toBe(later.toISOString());
  });

  it("the morning job computes it once per day", async () => {
    const morning = new Date(`${today}T01:00:00Z`); // 6:30 AM IST
    await runTick(morning);
    await runTick(new Date(morning.getTime() + 5 * 60 * 1000));
    const runs = await prisma.jobRun.findMany({ where: { job: "morning" } });
    expect(runs.map((r) => r.key).sort()).toEqual(
      [`morning:${otherId}:${today}`, `morning:${userId}:${today}`].sort(),
    );
    expect(await prisma.dailyRanking.count({ where: { userId } })).toBe(1);
  });
});
