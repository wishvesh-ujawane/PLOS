import "server-only";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { isPillarKey } from "@/lib/pillars";
import { listGoals, type GoalDto } from "@/server/goals/service";
import { habitStatuses } from "@/server/habits/service";
import { listOpenNudges } from "@/server/nudges/service";
import { scoreHistory } from "@/server/reviews/service";
import { toPillarDto, type PillarDto } from "./service";

/**
 * Pillar detail (PRD FR-PIL-03, API §7.3): weekly score history from finalised
 * reviews, signals, goals, habits with streaks and open tasks for one pillar.
 * Related memories come with the AI memory rebuild (Phase 10).
 */
const TASK_LIMIT = 20;

export interface Signal {
  code: string;
  text: string;
  severity: "INFO" | "WARN" | "ALERT";
  link: string | null;
}

export interface PillarDetailDto {
  pillar: PillarDto;
  scoreHistory: Array<{ weekStart: string; score: number }>;
  signals: Signal[];
  goals: GoalDto[];
  habits: Array<{
    id: string;
    title: string;
    streak: number;
    doneToday: boolean;
    dueToday: boolean;
  }>;
  openTasks: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: string;
    isOverdue: boolean;
  }>;
  memories: unknown[];
}

export async function getPillarDetail(userId: string, key: string): Promise<PillarDetailDto> {
  if (!isPillarKey(key)) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  const pillar = await prisma.pillar.findFirst({ where: { userId, key } });
  if (!pillar) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  const today = todayIst();
  const day = toDbDate(today);

  const [goals, habits, tasks, overdue, nudges, history] = await Promise.all([
    listGoals(userId, { pillarId: pillar.id }),
    habitStatuses(userId),
    prisma.task.findMany({
      where: { userId, pillarId: pillar.id, completedAt: null },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { id: "asc" }],
      take: TASK_LIMIT,
      select: { id: true, title: true, dueDate: true, priority: true },
    }),
    prisma.task.count({
      where: { userId, pillarId: pillar.id, completedAt: null, dueDate: { lt: day } },
    }),
    listOpenNudges(userId, { limit: 50 }),
    scoreHistory(userId, pillar.id),
  ]);

  const signals: Signal[] = [
    ...(overdue > 0
      ? [
          {
            code: "overdue_tasks",
            text: `${overdue} overdue ${overdue === 1 ? "task" : "tasks"}`,
            severity: overdue >= 3 ? ("ALERT" as const) : ("WARN" as const),
            link: "/tasks?view=OVERDUE",
          },
        ]
      : []),
    ...goals
      .filter((g) => g.status === "AT_RISK" || g.status === "OFF_TRACK")
      .map((g) => ({
        code: "goal_status",
        text: `${g.title}: ${g.status === "OFF_TRACK" ? "off track" : "at risk"}`,
        severity: g.status === "OFF_TRACK" ? ("ALERT" as const) : ("WARN" as const),
        link: "/goals",
      })),
    ...nudges.items
      .filter((n) => n.pillarId === pillar.id)
      .map((n) => ({ code: n.kind, text: n.title, severity: n.severity, link: n.linkUrl })),
  ];

  return {
    pillar: toPillarDto(pillar),
    scoreHistory: history,
    signals,
    goals,
    habits: habits
      .filter((h) => h.habit.pillarId === pillar.id)
      .map((h) => ({
        id: h.habit.id,
        title: h.habit.title,
        streak: h.before + (h.doneToday ? 1 : 0),
        doneToday: h.doneToday,
        dueToday: h.dueToday,
      })),
    openTasks: tasks.map((t) => {
      const dueDate = t.dueDate ? fromDbDate(t.dueDate) : null;
      return {
        id: t.id,
        title: t.title,
        dueDate,
        priority: t.priority,
        isOverdue: dueDate !== null && dueDate < today,
      };
    }),
    memories: [],
  };
}
