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
import { ensureDefaultPillars } from "@/server/pillars/defaults";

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
  await prisma.subTask.deleteMany({
    where: { OR: [{ task: { userId } }, { project: { userId } }] },
  });
  await prisma.timeBlock.deleteMany({ where: { userId } });
  await prisma.timeBlockTemplate.deleteMany({ where: { userId } });
  await prisma.task.deleteMany({ where: { userId } });
  await prisma.habitLog.deleteMany({ where: { userId } });
  await prisma.habit.deleteMany({ where: { userId } });
  await prisma.dailyPlan.deleteMany({ where: { userId } });
  await prisma.journal.deleteMany({ where: { userId } });
  await prisma.healthLog.deleteMany({ where: { userId } });
  await prisma.learningItem.deleteMany({ where: { userId } });
  await prisma.idea.deleteMany({ where: { userId } });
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
      workMode: "WFH",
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
        status: "ACTIVE",
        emoji: "🚀",
        color: "#6366f1",
        milestones: ["Foundation done", "AI module live", "First 30 day usage"],
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "12-week Fitness Plan",
        description: "Strength + cardio progression",
        type: "PERSONAL",
        status: "ACTIVE",
        emoji: "💪",
        color: "#ef4444",
        milestones: ["Baseline measurements", "Week 4 checkpoint", "Final assessment"],
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "Kitchen Renovation",
        description: "Quotes, design, contractor selection, execution",
        type: "PERSONAL",
        status: "PAUSED",
        emoji: "🏠",
        color: "#f59e0b",
      },
    }),
    prisma.project.create({
      data: {
        userId: user.id,
        title: "Q3 OKR Planning",
        description: "Roadmap, hiring plan, budget for next quarter",
        type: "OFFICIAL",
        status: "ACTIVE",
        emoji: "📈",
        color: "#0ea5e9",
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
      todayFlag: true,
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Replace placeholder chat UI",
      priority: "P2",
      todayFlag: false,
      dueDate: plusDays(2),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Persona engine spec",
      priority: "P2",
      todayFlag: false,
      dueDate: plusDays(5),
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Set up Vercel deploy",
      priority: "P3",
      todayFlag: false,
    },
    {
      userId: user.id,
      projectId: projPLOS.id,
      title: "Seed dev data (done)",
      priority: "P3",
      todayFlag: false,
      completed: true,
      completedAt: daysAgo(0),
    },
    // Fitness
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Buy resistance bands",
      priority: "P3",
      todayFlag: false,
      dueDate: plusDays(3),
    },
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Book gym induction",
      priority: "P2",
      todayFlag: true,
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projFitness.id,
      title: "Week 1 weigh-in",
      priority: "P3",
      todayFlag: false,
      completed: true,
      completedAt: daysAgo(2),
    },
    // Kitchen (paused)
    {
      userId: user.id,
      projectId: projHomeReno.id,
      title: "Collect 3 quotes from contractors",
      priority: "P4",
      todayFlag: false,
      dueDate: plusDays(14),
    },
    {
      userId: user.id,
      projectId: projHomeReno.id,
      title: "Finalise countertop material",
      priority: "P4",
      todayFlag: false,
    },
    // OKR
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Draft Q3 OKR document",
      priority: "P1",
      todayFlag: true,
      dueDate: today(),
    },
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Sync with engineering leads",
      priority: "P2",
      todayFlag: false,
      dueDate: plusDays(1),
    },
    {
      userId: user.id,
      projectId: projOKRId(projWriting),
      title: "Submit budget proposal",
      priority: "P1",
      todayFlag: false,
      dueDate: plusDays(7),
    },
    // Inbox (no project)
    {
      userId: user.id,
      title: "Renew driver's license",
      priority: "P2",
      todayFlag: false,
      dueDate: plusDays(10),
    },
    { userId: user.id, title: "Call dentist", priority: "P3", todayFlag: false },
    { userId: user.id, title: "Reply to mom", priority: "P2", todayFlag: true, dueDate: today() },
  ];

  await prisma.task.createMany({ data: tasksData });
  console.log(`   ✓ tasks     ${tasksData.length}`);

  // Add a couple of subtasks to one task
  const aiTask = await prisma.task.findFirst({
    where: { userId: user.id, title: "Wire AI multi-provider client" },
  });
  if (aiTask) {
    await prisma.subTask.createMany({
      data: [
        { taskId: aiTask.id, title: "Provider interface", order: 0 },
        { taskId: aiTask.id, title: "Ollama adapter", order: 1 },
        { taskId: aiTask.id, title: "Streaming completions", order: 2, completed: true },
        { taskId: aiTask.id, title: "Retry + cost telemetry", order: 3 },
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
        isRitual: false,
        color: "#0ea5e9",
        order: 0,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "30 min exercise",
        workModes: ["WFH", "WFO", "SATURDAY"],
        isRitual: false,
        color: "#ef4444",
        order: 1,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Read 20 pages",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        isRitual: false,
        color: "#a855f7",
        order: 2,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "No screens after 10pm",
        workModes: ["WFH", "WFO"],
        isRitual: false,
        color: "#64748b",
        order: 3,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Morning meditation 10 min",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        isRitual: true,
        ritualType: "morning",
        color: "#10b981",
        order: 4,
      },
    }),
    prisma.habit.create({
      data: {
        userId: user.id,
        title: "Evening journal",
        workModes: ["WFH", "WFO", "SATURDAY", "SUNDAY"],
        isRitual: true,
        ritualType: "evening",
        color: "#f59e0b",
        order: 5,
      },
    }),
  ]);

  const habitLogs: Prisma.HabitLogCreateManyInput[] = [];
  for (const habit of habits) {
    for (let d = 0; d < 30; d++) {
      // ~75% completion rate, weighted by recency
      const rate = 0.6 + (30 - d) * 0.01;
      if (Math.random() < rate) {
        habitLogs.push({ userId: user.id, habitId: habit.id, date: daysAgo(d), completed: true });
      }
    }
  }
  await prisma.habitLog.createMany({ data: habitLogs });
  console.log(`   ✓ habits    ${habits.length} (+ ${habitLogs.length} logs over 30 days)`);

  // 5. Goals ──────────────────────────────────────────────────────────────────
  await prisma.goal.createMany({
    data: [
      {
        userId: user.id,
        title: "Ship PLOS Phase 2",
        category: "CAREER",
        horizon: "SHORT",
        targetDate: plusDays(45),
        progress: 35,
        description: "AI module + nudges live",
      },
      {
        userId: user.id,
        title: "Run a half marathon",
        category: "HEALTH",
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
        category: "LEARNING",
        horizon: "LONG",
        progress: 41,
        unit: "books",
        targetValue: 24,
        currentValue: 10,
      },
      {
        userId: user.id,
        title: "Build 6-month emergency fund",
        category: "FINANCE",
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
        category: "RELATIONS",
        horizon: "LONG",
        progress: 70,
        description: "52 weeks, one date night per week",
      },
    ],
  });
  console.log("   ✓ goals     5 across CAREER/HEALTH/LEARNING/FINANCE/RELATIONS");

  // 6. Ideas ──────────────────────────────────────────────────────────────────
  await prisma.idea.createMany({
    data: [
      {
        userId: user.id,
        content: "PLOS browser extension to capture web articles → Ideas",
        tags: ["plos", "tooling"],
      },
      {
        userId: user.id,
        content: "Weekly review auto-generated from journal + habit logs",
        tags: ["plos", "reviews"],
      },
      {
        userId: user.id,
        content: "Voice journal — record 30s, transcribe with Whisper",
        tags: ["plos", "ai"],
      },
      {
        userId: user.id,
        content: "Side project: minimal HN reader with offline read-later",
        tags: ["sideproject"],
      },
      { userId: user.id, content: "Try cold showers for 30 days", tags: ["experiment"] },
      {
        userId: user.id,
        content: "Newsletter: monthly summary of what I learned",
        tags: ["writing"],
      },
      { userId: user.id, content: "Buy a standing desk converter", tags: ["purchase"] },
      { userId: user.id, content: "Photography weekend trip — Coorg or Hampi?", tags: ["travel"] },
    ],
  });
  console.log("   ✓ ideas     8");

  // 7. Health logs ────────────────────────────────────────────────────────────
  const healthLogs: Prisma.HealthLogCreateManyInput[] = [];
  for (let d = 0; d < 14; d++) {
    healthLogs.push({
      userId: user.id,
      type: "STEPS",
      date: daysAgo(d),
      value: 5000 + Math.round(Math.random() * 6000),
      unit: "steps",
    });
    healthLogs.push({
      userId: user.id,
      type: "SLEEP",
      date: daysAgo(d),
      value: 6 + Math.random() * 2.5,
      unit: "hr",
    });
    healthLogs.push({
      userId: user.id,
      type: "WATER",
      date: daysAgo(d),
      value: 1.5 + Math.random() * 1.5,
      unit: "L",
    });
  }
  healthLogs.push({ userId: user.id, type: "WEIGHT", date: daysAgo(0), value: 72.4, unit: "kg" });
  healthLogs.push({ userId: user.id, type: "WEIGHT", date: daysAgo(7), value: 72.9, unit: "kg" });
  healthLogs.push({ userId: user.id, type: "WEIGHT", date: daysAgo(14), value: 73.2, unit: "kg" });
  await prisma.healthLog.createMany({ data: healthLogs });
  console.log(`   ✓ health    ${healthLogs.length} entries (steps + sleep + water + weight)`);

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
        startedAt: daysAgo(20),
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
        startedAt: daysAgo(14),
      },
      {
        userId: user.id,
        title: "Spanish A2 (Duolingo)",
        type: "SKILL",
        status: "ACTIVE",
        provider: "Duolingo",
        progress: 25,
        level: "Beginner",
        startedAt: daysAgo(60),
      },
      {
        userId: user.id,
        title: "AWS Solutions Architect Associate",
        type: "CERTIFICATION",
        status: "PAUSED",
        progress: 40,
        startedAt: daysAgo(90),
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
        mood: j.mood,
        contentText: j.text,
        contentJson: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: j.text }] }],
        },
      },
    });
  }
  console.log(`   ✓ journal   ${journals.length} entries`);

  // 10. Daily plan for today ──────────────────────────────────────────────────
  await prisma.dailyPlan.create({
    data: {
      userId: user.id,
      date: today(),
      workMode: "WFH",
      topPriorities: ["Wire AI multi-provider client", "Draft Q3 OKR document", "30 min workout"],
      morningNote: "Focus on AI module today. Energy is high. Coffee is on.",
      aiNudge:
        "Good morning, Demo. Your top priority is shipping the AI client — block 90 min of deep work this morning before meetings.",
    },
  });
  console.log("   ✓ daily-plan today");

  // 11. TimeBlock templates per work mode ─────────────────────────────────────
  await prisma.timeBlockTemplate.createMany({
    data: [
      {
        userId: user.id,
        workMode: "WFH",
        isDefault: true,
        slots: [
          {
            id: "s1",
            title: "Morning ritual",
            startMin: 360,
            endMin: 420,
            kind: "RITUAL",
            flex: false,
          },
          {
            id: "s2",
            title: "Deep work",
            startMin: 420,
            endMin: 600,
            kind: "DEEP_WORK",
            flex: true,
          },
          { id: "s3", title: "Lunch", startMin: 720, endMin: 780, kind: "MEAL", flex: false },
          {
            id: "s4",
            title: "Admin + email",
            startMin: 780,
            endMin: 840,
            kind: "ADMIN",
            flex: true,
          },
          {
            id: "s5",
            title: "Deep work",
            startMin: 840,
            endMin: 1020,
            kind: "DEEP_WORK",
            flex: true,
          },
          {
            id: "s6",
            title: "Exercise",
            startMin: 1080,
            endMin: 1140,
            kind: "EXERCISE",
            flex: true,
          },
          {
            id: "s7",
            title: "Evening journal",
            startMin: 1320,
            endMin: 1350,
            kind: "RITUAL",
            flex: false,
          },
        ],
      },
      {
        userId: user.id,
        workMode: "WFO",
        isDefault: true,
        slots: [
          {
            id: "s1",
            title: "Morning ritual",
            startMin: 360,
            endMin: 420,
            kind: "RITUAL",
            flex: false,
          },
          { id: "s2", title: "Commute", startMin: 480, endMin: 540, kind: "COMMUTE", flex: false },
          { id: "s3", title: "Work", startMin: 540, endMin: 720, kind: "DEEP_WORK", flex: true },
          { id: "s4", title: "Lunch", startMin: 750, endMin: 810, kind: "MEAL", flex: false },
          { id: "s5", title: "Work", startMin: 810, endMin: 1050, kind: "DEEP_WORK", flex: true },
          {
            id: "s6",
            title: "Commute",
            startMin: 1050,
            endMin: 1110,
            kind: "COMMUTE",
            flex: false,
          },
          {
            id: "s7",
            title: "Evening journal",
            startMin: 1320,
            endMin: 1350,
            kind: "RITUAL",
            flex: false,
          },
        ],
      },
      {
        userId: user.id,
        workMode: "SATURDAY",
        isDefault: true,
        slots: [
          { id: "s1", title: "Sleep in", startMin: 0, endMin: 480, kind: "SLEEP", flex: false },
          {
            id: "s2",
            title: "Long workout",
            startMin: 540,
            endMin: 660,
            kind: "EXERCISE",
            flex: true,
          },
          {
            id: "s3",
            title: "Personal project",
            startMin: 720,
            endMin: 900,
            kind: "PERSONAL",
            flex: true,
          },
          {
            id: "s4",
            title: "Date night",
            startMin: 1140,
            endMin: 1320,
            kind: "PERSONAL",
            flex: false,
          },
        ],
      },
      {
        userId: user.id,
        workMode: "SUNDAY",
        isDefault: true,
        slots: [
          { id: "s1", title: "Sleep in", startMin: 0, endMin: 480, kind: "SLEEP", flex: false },
          {
            id: "s2",
            title: "Family time",
            startMin: 540,
            endMin: 720,
            kind: "PERSONAL",
            flex: false,
          },
          {
            id: "s3",
            title: "Weekly review",
            startMin: 1020,
            endMin: 1140,
            kind: "ADMIN",
            flex: false,
          },
          { id: "s4", title: "Read", startMin: 1200, endMin: 1320, kind: "LEARNING", flex: true },
        ],
      },
    ],
  });
  console.log("   ✓ templates 4 (WFH, WFO, SATURDAY, SUNDAY)");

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
