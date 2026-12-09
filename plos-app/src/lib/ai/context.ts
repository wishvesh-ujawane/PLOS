/**
 * Personal context engine.
 *
 * Builds a compact "what the AI needs to know about this user right now"
 * block that gets injected into the chat system prompt every turn.
 *
 * Includes: name, recent goals, today's open tasks, this week's habit
 * completion summary, latest journal mood, and the top-K AiMemory rows.
 *
 * Designed to stay under ~1500 tokens — tight enough to inject every turn,
 * rich enough to feel personal.
 */
import { todayIst as isoToday } from "@/lib/dates";
import { workModeForDate, type WeekdayWorkModes } from "@/lib/planning";
import { fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { todayIsoIst } from "@/lib/utils";

const MAX_GOALS = 5;
const MAX_TASKS = 8;
const MAX_PROJECTS = 5;
const MAX_MEMORIES = 12;

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toISOString().slice(0, 10);
}

/**
 * UTC midnight of the user's IST calendar "today". Used as the lower bound
 * for date-range queries against `@db.Date` columns (which store UTC midnight
 * of the intended calendar day).
 */
function todayIst(): Date {
  const iso = todayIsoIst(); // YYYY-MM-DD in IST
  return new Date(`${iso}T00:00:00.000Z`);
}

function daysAgoIst(n: number): Date {
  const t = todayIst();
  return new Date(t.getTime() - n * 86400_000);
}

export interface ContextBundle {
  /** Compact text block ready to drop into a system prompt. */
  text: string;
  /** Echoed counts for client-side debugging / observability. */
  meta: {
    goals: number;
    tasks: number;
    projects: number;
    habits: number;
    memories: number;
    journalDays: number;
  };
  /** Memory ids referenced — used to bump lastUsedAt + useCount after the turn. */
  usedMemoryIds: string[];
}

/**
 * Pulls the user's live context. All queries are scoped by userId; no caller
 * outside this file should be reading these tables for AI purposes.
 */
export async function buildUserContext(userId: string): Promise<ContextBundle> {
  const [user, goals, tasks, projects, habits, habitLogs, journal, memories] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, email: true, workModeByWeekday: true },
    }),
    prisma.goal.findMany({
      where: { userId, archivedAt: null, completedAt: null },
      orderBy: [{ targetDate: "asc" }, { updatedAt: "desc" }],
      take: MAX_GOALS,
      select: {
        title: true,
        pillar: { select: { name: true } },
        horizon: true,
        progress: true,
        targetDate: true,
      },
    }),
    prisma.task.findMany({
      where: { userId, completedAt: null },
      orderBy: [
        { plannedFor: { sort: "desc", nulls: "last" } },
        { dueDate: "asc" },
        { priority: "asc" },
      ],
      take: MAX_TASKS,
      select: {
        title: true,
        priority: true,
        dueDate: true,
        plannedFor: true,
        project: { select: { title: true } },
      },
    }),
    prisma.project.findMany({
      where: { userId, stage: { in: ["FOCUS", "LIVE"] } },
      orderBy: { updatedAt: "desc" },
      take: MAX_PROJECTS,
      select: { id: true, title: true, type: true },
    }),
    prisma.habit.findMany({
      where: { userId, archivedAt: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, title: true, ritualType: true },
    }),
    prisma.habitLog.findMany({
      where: { userId, date: { gte: daysAgoIst(7) } },
      select: { habitId: true },
    }),
    prisma.journal.findFirst({
      where: { userId },
      orderBy: { date: "desc" },
      select: { date: true, contentText: true },
    }),
    prisma.aiMemory.findMany({
      where: {
        userId,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: [{ pinned: "desc" }, { salience: "desc" }, { updatedAt: "desc" }],
      take: MAX_MEMORIES,
      select: { id: true, kind: true, content: true, salience: true },
    }),
  ]);

  const habitCounts = new Map<string, number>();
  for (const l of habitLogs) habitCounts.set(l.habitId, (habitCounts.get(l.habitId) ?? 0) + 1);

  const lines: string[] = [];
  lines.push("=== PERSONAL CONTEXT (real-time snapshot — use it to personalise replies) ===");

  // User
  const displayName = user?.firstName?.trim() || user?.email?.split("@")[0] || "the user";
  const mode = user
    ? workModeForDate(isoToday(), user.workModeByWeekday as WeekdayWorkModes)
    : null;
  lines.push(`User: ${displayName}${mode ? ` (mode: ${mode})` : ""}`);
  lines.push(`Today (IST): ${fmtDate(todayIst())}`);

  // Memories
  if (memories.length) {
    lines.push("");
    lines.push("Long-term memory:");
    for (const m of memories) lines.push(`- [${m.kind} s${m.salience}] ${m.content}`);
  }

  // Goals
  lines.push("");
  if (goals.length) {
    lines.push(`Active goals (${goals.length}):`);
    for (const g of goals) {
      lines.push(
        `- [${g.pillar?.name ?? "No pillar"}/${g.horizon}] ${g.title} — ${g.progress}%${g.targetDate ? ` by ${fmtDate(g.targetDate)}` : ""}`,
      );
    }
  } else {
    lines.push("Active goals: none");
  }

  // Projects
  lines.push("");
  if (projects.length) {
    lines.push(`Active projects (${projects.length}):`);
    for (const p of projects) lines.push(`- ${p.title} (${p.type.toLowerCase()})`);
  } else {
    lines.push("Active projects: none");
  }

  // Tasks
  lines.push("");
  if (tasks.length) {
    lines.push(`Open tasks (top ${tasks.length}):`);
    for (const t of tasks) {
      const due = t.dueDate ? ` due ${fmtDate(t.dueDate)}` : "";
      const today = t.plannedFor && fromDbDate(t.plannedFor) === todayIsoIst() ? " [today]" : "";
      const proj = t.project?.title ? ` <${t.project.title}>` : "";
      lines.push(`- [${t.priority}] ${t.title}${due}${today}${proj}`);
    }
  } else {
    lines.push("Open tasks: none");
  }

  // Habits this week
  lines.push("");
  if (habits.length) {
    const summary = habits
      .map((h) => `${h.title} ${habitCounts.get(h.id) ?? 0}/7`)
      .slice(0, 8)
      .join(", ");
    lines.push(`Habits this week: ${summary}`);
  } else {
    lines.push("Habits: none configured");
  }

  // Journal
  if (journal) {
    lines.push("");
    const snippet = (journal.contentText || "").trim().replace(/\s+/g, " ").slice(0, 240);
    lines.push(`Latest journal (${fmtDate(journal.date)}): ${snippet || "(no text)"}`);
  }

  lines.push("");
  lines.push("=== END PERSONAL CONTEXT ===");

  return {
    text: lines.join("\n"),
    meta: {
      goals: goals.length,
      tasks: tasks.length,
      projects: projects.length,
      habits: habits.length,
      memories: memories.length,
      journalDays: journal ? 1 : 0,
    },
    usedMemoryIds: memories.map((m) => m.id),
  };
}

/** Bumps lastUsedAt + useCount on the memories that were injected. */
export async function markMemoriesUsed(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await prisma.aiMemory.updateMany({
    where: { id: { in: ids } },
    data: { lastUsedAt: new Date(), useCount: { increment: 1 } },
  });
}
