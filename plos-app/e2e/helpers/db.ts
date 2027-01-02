/**
 * DB helpers for E2E tests.
 * Direct Prisma access against `plos_test` (NEVER against dev / prod).
 *
 * Use these in test.beforeEach to keep specs independent.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { toDbDate, todayIst } from "@/lib/dates";
import { createPrismaClient } from "@/lib/prisma-client";

let _prisma: PrismaClient | null = null;

export function prismaTest(): PrismaClient {
  if (_prisma) return _prisma;
  const url = process.env.DATABASE_URL ?? "";
  if (!/\/plos_test(\b|$|\?)/i.test(url)) {
    throw new Error(`[prismaTest] DATABASE_URL must end in /plos_test. Got: ${url}`);
  }
  _prisma = createPrismaClient(url);
  return _prisma;
}

/**
 * Remove every row of user-scoped data for the given user.
 * Leaves the User row itself intact (auth helpers depend on it).
 */
export async function wipeUserData(userId: string): Promise<void> {
  const p = prismaTest();
  // Order matters: children before parents (FKs).
  await p.rankingFeedback.deleteMany({ where: { userId } });
  await p.task.deleteMany({ where: { userId } });
  await p.timeBlock.deleteMany({ where: { userId } });
  await p.templateBlock.deleteMany({ where: { userId } });
  await p.habitLog.deleteMany({ where: { userId } });
  await p.habit.deleteMany({ where: { userId } });
  await p.dailyEntry.deleteMany({ where: { userId } });
  await p.journal.deleteMany({ where: { userId } });
  await p.healthLog.deleteMany({ where: { userId } });
  await p.medication.deleteMany({ where: { userId } });
  await p.checkup.deleteMany({ where: { userId } });
  await p.review.deleteMany({ where: { userId } });
  await p.learningItem.deleteMany({ where: { userId } });
  await p.inboxItem.deleteMany({ where: { userId } });
  await p.note.deleteMany({ where: { userId } });
  await p.link.deleteMany({ where: { userId } });
  await p.goal.deleteMany({ where: { userId } });
  // After goals: a goal measured by a KPI can't outlive its business (goals CHECK).
  await p.business.deleteMany({ where: { userId } });
  await p.project.deleteMany({ where: { userId } });
  await p.focus.deleteMany({ where: { userId } });
  await p.vision.deleteMany({ where: { userId } });
  // Phase 9: finance. Transactions and snapshots first (their batch and category are RESTRICT).
  await p.financeTransaction.deleteMany({ where: { userId } });
  await p.plannerSnapshot.deleteMany({ where: { userId } });
  await p.importBatch.deleteMany({ where: { userId } });
  await p.financeNoteRule.deleteMany({ where: { userId } });
  await p.financeCategory.deleteMany({ where: { userId } });
  await p.liabilityTerm.deleteMany({ where: { userId } });
  await p.apiToken.deleteMany({ where: { userId } });
  // Phase 5: people cascade to contact logs; key dates and nudges are separate.
  await p.keyDate.deleteMany({ where: { userId } });
  await p.person.deleteMany({ where: { userId } });
  await p.nudge.deleteMany({ where: { userId } });
  // Phase 8: rankings, feedback, About me profile and life events.
  await p.dailyRanking.deleteMany({ where: { userId } });
  await p.profileSection.deleteMany({ where: { userId } });
  await p.lifeEvent.deleteMany({ where: { userId } });
  // Phase 10: chat (messages cascade), memories and AI actions.
  await p.chatSession.deleteMany({ where: { userId } });
  await p.aiMemory.deleteMany({ where: { userId } });
  await p.aiAction.deleteMany({ where: { userId } });
  await p.rateLimit.deleteMany({ where: { key: { startsWith: "chat:" } } });
  // Phase 12: notification settings, devices and the delivery log.
  await p.notificationPref.deleteMany({ where: { userId } });
  await p.pushSubscription.deleteMany({ where: { userId } });
  await p.notificationLog.deleteMany({ where: { userId } });
  await p.rateLimit.deleteMany({ where: { key: { startsWith: "notify-test:" } } });
  // Phase 11: a Life-Board import or the routine step changes pillars and settings.
  await p.pillar.updateMany({
    where: { userId },
    data: { score: null, nowText: null, targetText: null, nextText: null, statusUpdatedAt: null },
  });
  await p.user.update({
    where: { id: userId },
    data: { onboardedAt: new Date(), quietStartMin: 1350, quietEndMin: 390 },
  });
  // Sessions cleared so the cookie set in a previous test doesn't bleed.
  await markDayStarted(userId);
}

/**
 * The home page opens "Plan your day" until today is started (FR-PLN-10).
 * Specs start with today marked done; `p7-today` clears it to test the flow.
 */
export async function markDayStarted(userId: string, started = true): Promise<void> {
  const date = toDbDate(todayIst());
  const dayStartedAt = started ? new Date() : null;
  await prismaTest().dailyEntry.upsert({
    where: { userId_date: { userId, date } },
    create: { userId, date, dayStartedAt },
    update: { dayStartedAt, dayStartSkipped: false },
  });
}

/**
 * Optional baseline data for read-only tests that just need *something*
 * on the page. Specs that exercise creation should NOT call this.
 */
export async function seedBaseline(userId: string): Promise<void> {
  const p = prismaTest();
  await p.task.createMany({
    data: [
      {
        userId,
        title: "Baseline task A",
        priority: "P2",
      },
      {
        userId,
        title: "Baseline task B",
        priority: "P3",
      },
    ],
  });
  await p.habit.create({
    data: {
      userId,
      title: "Baseline habit",
    },
  });
  await p.goal.create({
    data: {
      userId,
      title: "Baseline goal",
      horizon: "MEDIUM",
    },
  });
}

/**
 * Look up the canonical E2E user by email. Created by global.setup.ts.
 */
export async function getE2EUserId(): Promise<string> {
  const email = process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local";
  const user = await prismaTest().user.findUnique({ where: { email } });
  if (!user) {
    throw new Error(`[getE2EUserId] User ${email} not found. Did global setup run?`);
  }
  return user.id;
}
