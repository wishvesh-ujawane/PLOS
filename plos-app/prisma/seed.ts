/**
 * PLOS dev seed — populates a dedicated demo user with realistic data
 * across every Phase 1 module so the UI is fully exercised on a fresh DB.
 *
 *   npm run db:dev:seed     → seeds plos_dev    (default)
 *   npm run db:test:seed    → seeds plos_test
 *
 * Safety:
 *   - Refuses to run when DATABASE_URL points at plos_prod (:5433).
 *     Override with SEED_ALLOW_PROD=1 (you should never need to).
 *   - Always targets demo@plos.local — never touches your real account.
 *   - Wipes only the demo user's data before re-seeding (idempotent).
 *
 * Login: demo@plos.local / demo1234
 */
import type { Prisma } from "@/generated/prisma/client";
import bcrypt from "bcryptjs";
import { createPrismaClient } from "@/lib/prisma-client";
import { addDays, toDbDate, todayIst } from "@/lib/dates";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { STARTER_TEMPLATES } from "@/server/planning/rules";

const prisma = createPrismaClient(process.env.DATABASE_URL ?? "");

const DEMO_EMAIL = "demo@plos.local";
const DEMO_PASSWORD = "demo1234";

function assertNotProd() {
  const url = process.env.DATABASE_URL ?? "";
  const looksLikeProd =
    url.includes(":5433") || url.includes("/plos_prod") || url.includes("plos_prod_user");
  if (looksLikeProd && process.env.SEED_ALLOW_PROD !== "1") {
    console.error(
      "🛑 Refusing to seed: DATABASE_URL points at plos_prod.\n" +
        "   Per ADL: PROD is never seeded. Use `npm run db:dev:seed` instead.\n" +
        "   (override only if you really mean it: SEED_ALLOW_PROD=1)",
    );
    process.exit(1);
  }
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
}

function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function plusDays(n: number): Date {
  const d = today();
  d.setDate(d.getDate() + n);
  return d;
}

async function wipeDemoUserData(userId: string) {
  // Order matters — children before parents (FK)
  await prisma.timeBlock.deleteMany({ where: { userId } });
  await prisma.templateBlock.deleteMany({ where: { userId } });
  await prisma.task.deleteMany({ where: { userId } });
  await prisma.habitLog.deleteMany({ where: { userId } });
  await prisma.habit.deleteMany({ where: { userId } });
  await prisma.dailyEntry.deleteMany({ where: { userId } });
  await prisma.journal.deleteMany({ where: { userId } });
  await prisma.healthLog.deleteMany({ where: { userId } });
  await prisma.checkup.deleteMany({ where: { userId } });
  await prisma.learningItem.deleteMany({ where: { userId } });
  await prisma.inboxItem.deleteMany({ where: { userId } });
  await prisma.goal.deleteMany({ where: { userId } });
  await prisma.project.deleteMany({ where: { userId } });
  await prisma.session.deleteMany({ where: { userId } });
}

async function main() {
  assertNotProd();

  console.log("🌱 Seeding PLOS dev data…");
  console.log(`   DB: ${process.env.DATABASE_URL?.replace(/:[^@]+@/, ":***@") ?? "(unset)"}`);

  // 1. Demo user (upsert) ─────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash, firstName: "Demo", lastName: "User" },
    create: {
      email: DEMO_EMAIL,
      firstName: "Demo",
      lastName: "User",
      passwordHash,
    },
  });
  console.log(`   ✓ user      ${user.email}`);
  await ensureDefaultPillars(prisma, user.id);

  await wipeDemoUserData(user.id);

  // 2. Projects ───────────────────────────────────────────────────────────────
  const [projPLOS, projFitness, projHomeReno, projWriting] = await Promise.all([
    prisma.project.create({
      data: {
        userId: user.id,
        title: "Ship PLOS v1",
        description: "Build the personal life operating system end-to-end",
        type: "PERSONAL",
        stage: "FOCUS",
        emoji: "🚀",
        milestones: ["Foundation done", "AI module live", "First 30 day usage"],
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "12-week Fitness Plan",
        description: "Strength + cardio progression",
        type: "PERSONAL",
        stage: "LIVE",
        emoji: "💪",
        milestones: ["Baseline measurements", "Week 4 checkpoint", "Final assessment"],
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "Kitchen Renovation",
        description: "Quotes, design, contractor selection, execution",
        type: "PERSONAL",
        stage: "PARKED",
        emoji: "🏠",
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "Q3 OKR Planning",
        description: "Roadmap, hiring plan, budget for next quarter",
        type: "OFFICIAL",
        stage: "LIVE",
        emoji: "📈",
      },
    }),
  ]);
  console.log("   ✓ projects  4 (PLOS, Fitness, Kitchen, OKR)");

  // 3. Tasks ──────────────────────────────────────────────────────────────────
  const tasksData: Prisma.TaskCreateManyInput[] = [
    // PLOS project
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Wire AI multi-provider client",
      priority: "P1",
      plannedFor: today(),
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Replace placeholder chat UI",
      priority: "P2",
      dueDate: plusDays(2),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Persona engine spec",
      priority: "P2",
      dueDate: plusDays(5),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Set up Vercel deploy",
      priority: "P3",
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Seed dev data (done)",
      priority: "P3",
      completedAt: daysAgo(0),
    },
    // Fitness
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Buy resistance bands",
      priority: "P3",
      dueDate: plusDays(3),
    },
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Book gym induction",
      priority: "P2",
      plannedFor: today(),
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Week 1 weigh-in",
      priority: "P3",
      completedAt: daysAgo(2),
    },
    // Kitchen (paused)
    {
      userId: user.id,
      projectId: projHomeReno.id,
      title: "Collect 3 quotes from contractors",
      priority: "P4",
      dueDate: plusDays(14),
    },
    {
      userId: user.id,
      projectId: projHomeReno.id,
      title: "Finalise countertop material",
      priority: "P4",
    },
    // OKR
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Draft Q3 OKR document",
      priority: "P1",
      plannedFor: today(),
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Sync with engineering leads",
      priority: "P2",
      dueDate: plusDays(1),
    },
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Submit budget proposal",
      priority: "P1",
      dueDate: plusDays(7),
    },
    // Inbox (no project)
    {
      userId: user.id,
      title: "Renew driver's license",
      priority: "P2",
      dueDate: plusDays(10),
    },
    { userId: user.id, title: "Call dentist", priority: "P3" },
    {
      userId: user.id,
      title: "Reply to mom",
      priority: "P2",
      plannedFor: today(),
      dueDate: today(),
    },
  ];

  await prisma.task.createMany({ data: tasksData });
  console.log(`   ✓ tasks     ${tasksData.length}`);

  // Add a couple of subtasks to one task
  const aiTask = await prisma.task.findFirst({
    where: { userId: user.id, title: "Wire AI multi-provider client" },
  });
  if (aiTask) {
    const sub = { userId: user.id, taskId: aiTask.id };
    await prisma.subtask.createMany({
      data: [
        { ...sub, title: "Provider interface", sortOrder: 0 },
        { ...sub, title: "Ollama adapter", sortOrder: 1 },
        { ...sub, title: "Streaming completions", sortOrder: 2, completedAt: new Date() },
        { ...sub, title: "Retry + cost telemetry", sortOrder: 3 },
      ],
    });
    console.log("   ✓ subtasks  4 (on AI task)");
  }

  // 4. Habits + 30 days of logs ───────────────────────────────────────────────
  const habits = await Promise.all([
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Drink 2 L water",
        workModes: ["WFH", "WFO"],
        sortOrder: 0,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "30 min exercise",
        workModes: ["WFH", "WFO", "SATURDAY"],
        sortOrder: 1,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Read 20 pages",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        sortOrder: 2,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "No screens after 10pm",
        workModes: ["WFH", "WFO"],
        sortOrder: 3,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Morning meditation 10 min",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        ritualType: "MORNING",
        sortOrder: 4,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Evening journal",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        ritualType: "EVENING",
        sortOrder: 5,
      },
    }),
  ]);

  const habitLogs: Prisma.HabitLogCreateManyInput[] = [];
  for (const habit of habits) {
    for (let d = 0; d < 30; d++) {
      // ~75% completion rate, weighted by recency
      const rate = 0.6 + (30 - d) * 0.01;
      if (Math.random() < rate) {
        habitLogs.push({ userId: user.id, habitId: habit.id, date: daysAgo(d) });
      }
    }
  }
  await prisma.habitLog.createMany({ data: habitLogs });
  console.log(`   ✓ habits    ${habits.length} (+ ${habitLogs.length} logs over 30 days)`);

  // 5. Goals ──────────────────────────────────────────────────────────────────
  const pillarIds = Object.fromEntries(
    (await prisma.pillar.findMany({ where: { userId: user.id } })).map((p) => [p.key, p.id]),
  );
  await prisma.goal.createMany({
    data: [
      {
        userId: user.id,
        title: "Ship PLOS Phase 2",
        pillarId: pillarIds.CAREER,
        horizon: "SHORT",
        targetDate: plusDays(45),
        progress: 35,
        description: "AI module + nudges live",
      },
      {
        userId: user.id,
        title: "Run a half marathon",
        pillarId: pillarIds.HEALTH,
        horizon: "MEDIUM",
        targetDate: plusDays(120),
        progress: 20,
        unit: "km",
        targetValue: 21.1,
        currentValue: 5.0,
      },
      {
        userId: user.id,
        title: "Read 24 books this year",
        pillarId: pillarIds.LEARNING,
        horizon: "LONG",
        progress: 41,
        unit: "books",
        targetValue: 24,
        currentValue: 10,
      },
      {
        userId: user.id,
        title: "Build 6-month emergency fund",
        pillarId: pillarIds.FINANCE,
        horizon: "MEDIUM",
        targetDate: plusDays(180),
        progress: 60,
        unit: "USD",
        targetValue: 18000,
        currentValue: 10800,
      },
      {
        userId: user.id,
        title: "Weekly date night",
        pillarId: pillarIds.RELATIONSHIPS,
        horizon: "LONG",
        progress: 70,
        description: "52 weeks, one date night per week",
      },
    ],
  });
  console.log("   ✓ goals     5 across CAREER/HEALTH/LEARNING/FINANCE/RELATIONS");

  // 6. Ideas ──────────────────────────────────────────────────────────────────
  await prisma.inboxItem.createMany({
    data: [
      {
        userId: user.id,
        content: "PLOS browser extension to capture web articles → Ideas",
      },
      {
        userId: user.id,
        content: "Weekly review auto-generated from journal + habit logs",
      },
      {
        userId: user.id,
        content: "Voice journal — record 30s, transcribe with Whisper",
      },
      {
        userId: user.id,
        content: "Side project: minimal HN reader with offline read-later",
      },
      { userId: user.id, content: "Try cold showers for 30 days" },
      {
        userId: user.id,
        content: "Newsletter: monthly summary of what I learned",
      },
      { userId: user.id, content: "Buy a standing desk converter" },
      { userId: user.id, content: "Photography weekend trip — Coorg or Hampi?" },
    ],
  });
  console.log("   ✓ ideas     8");

  // 7. Health logs ────────────────────────────────────────────────────────────
  const healthLogs: Prisma.HealthLogCreateManyInput[] = [];
  const round = (n: number, places: number) => Number(n.toFixed(places));
  for (let d = 0; d < 14; d++) {
    healthLogs.push({
      userId: user.id,
      metric: "STEPS",
      date: daysAgo(d),
      value: 5000 + Math.round(Math.random() * 6000),
    });
    healthLogs.push({
      userId: user.id,
      metric: "SLEEP_HOURS",
      date: daysAgo(d),
      value: round(6 + Math.random() * 2.5, 2),
    });
    healthLogs.push({
      userId: user.id,
      metric: "WATER_L",
      date: daysAgo(d),
      value: round(1.5 + Math.random() * 1.5, 2),
    });
    if (d % 2 === 0) {
      healthLogs.push({
        userId: user.id,
        metric: "WORKOUT_MIN",
        date: daysAgo(d),
        value: 30,
        workoutType: "Walk",
      });
    }
  }
  healthLogs.push({ userId: user.id, metric: "WEIGHT_KG", date: daysAgo(0), value: 72.4 });
  healthLogs.push({ userId: user.id, metric: "WEIGHT_KG", date: daysAgo(7), value: 72.9 });
  await prisma.healthLog.createMany({ data: healthLogs });
  await prisma.checkup.create({
    data: {
      userId: user.id,
      type: "Blood work",
      intervalMonths: 12,
      lastDoneOn: daysAgo(330),
      nextDueOn: daysAgo(-35),
    },
  });
  console.log(`   ✓ health    ${healthLogs.length} entries + 1 checkup (fake values)`);

  // 8. Learning items ─────────────────────────────────────────────────────────
  await prisma.learningItem.createMany({
    data: [
      {
        userId: user.id,
        title: "Designing Data-Intensive Applications",
        type: "BOOK",
        status: "ACTIVE",
        provider: "O'Reilly",
        progress: 35,
        totalUnits: 600,
        doneUnits: 210,
        pillarId: pillarIds.LEARNING,
        startedOn: daysAgo(20),
      },
      {
        userId: user.id,
        title: "Frontend Masters: Advanced React",
        type: "COURSE",
        status: "ACTIVE",
        provider: "Frontend Masters",
        url: "https://frontendmasters.com",
        progress: 60,
        totalUnits: 12,
        doneUnits: 7,
        level: "Advanced",
        pillarId: pillarIds.CAREER,
        startedOn: daysAgo(14),
      },
      {
        userId: user.id,
        title: "Spanish A2 (Duolingo)",
        type: "SKILL",
        status: "ACTIVE",
        provider: "Duolingo",
        progress: 25,
        level: "Beginner",
        pillarId: pillarIds.LEARNING,
        startedOn: daysAgo(60),
      },
      {
        userId: user.id,
        title: "AWS Solutions Architect Associate",
        type: "CERTIFICATION",
        status: "PAUSED",
        pillarId: pillarIds.CAREER,
        progress: 40,
        startedOn: daysAgo(90),
        // Fake values that trigger the exam and voucher alerts (FR-LRN-02).
        examDate: toDbDate(addDays(todayIst(), 10)),
        voucherValue: 150,
        voucherCurrency: "USD",
        voucherExpiresOn: toDbDate(addDays(todayIst(), 25)),
      },
    ],
  });
  console.log("   ✓ learning  4 items (BOOK + COURSE + SKILL + CERT)");

  // 9. Journal entries — last 5 days ──────────────────────────────────────────
  const journals = [
    {
      d: 0,
      text: "Shipped the local DB migration. Big milestone — zero remote DB now. PLOS feels real.",
      mood: "😄",
    },
    {
      d: 1,
      text: "Wrestled with Docker Desktop for 90 minutes. Fix was wsl --unregister docker-desktop. Lesson noted.",
      mood: "😤",
    },
    { d: 2, text: "Slow day. Skipped exercise. Going to walk in the evening.", mood: "😐" },
    {
      d: 4,
      text: "Read 50 pages of DDIA. Chapter on replication is gold. Sketched diagrams.",
      mood: "🤓",
    },
    {
      d: 6,
      text: "Cooked Thai curry from scratch. Date night was great. Booked tickets for the weekend trip.",
      mood: "🥰",
    },
  ];
  for (const j of journals) {
    await prisma.journal.create({
      data: {
        userId: user.id,
        date: daysAgo(j.d),
        contentText: j.text,
        contentJson: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: j.text }] }],
        },
      },
    });
  }
  console.log(`   ✓ journal   ${journals.length} entries`);

  // 10. Today's entry and the starter routine (DATABASE §6.13, §6.16) ─────────
  await prisma.dailyEntry.create({
    data: { userId: user.id, date: today(), oneThing: "Wire the AI multi-provider client" },
  });
  await prisma.templateBlock.createMany({
    data: (Object.keys(STARTER_TEMPLATES) as Array<keyof typeof STARTER_TEMPLATES>).flatMap(
      (workMode) => STARTER_TEMPLATES[workMode].map((b) => ({ userId: user.id, workMode, ...b })),
    ),
  });
  console.log("   ✓ routine   starter templates for WFH, WFO, SATURDAY, SUNDAY");

  console.log("\n🌱 Done.");
  console.log(`   Login:    ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log("   Open:     http://localhost:3000/login\n");
}

// Helper that just returns id — keeps inline tasksData readable.
function projOKRId(p: { id: string }) {
  return p.id;
}

main()
  .catch((e) => {
    console.error("🔴 Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
