import "server-only";
import { fromDbDate, istMinutes, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { workModeForDate, type WorkMode } from "@/lib/planning";
import { nextOccurrence } from "@/lib/relations";
import type { StartDayInput } from "@/lib/validations/planning";
import { habitStatuses } from "@/server/habits/service";
import { todayTasks, type TaskDto } from "@/server/tasks/service";
import { prepareDay, weekdayModes } from "./service";

/**
 * "Plan your day" (PRD FR-PLN-10): the morning brief and the data for its four
 * steps, and finishing or skipping it. Rule-based now; Phase 8 adds the ranked
 * One Thing and Phase 10 the AI wording.
 */
const CANDIDATE_LIMIT = 20;
const BRIEF_ITEMS = 3;

export interface MorningBrief {
  firstName: string | null;
  /** The first fixed (locked or not movable) block still ahead today. */
  firstFixed: { title: string; startMin: number } | null;
  overdueCount: number;
  habitsDue: number;
  keyDatesToday: string[];
  nudges: Array<{ id: string; title: string; linkUrl: string | null }>;
}

export interface StartDto {
  date: string;
  started: boolean;
  skipped: boolean;
  workMode: WorkMode;
  brief: MorningBrief;
  oneThing: string | null;
  oneThingSuggestion: string | null;
  /** Open Today tasks without a block that day, in Today order. */
  candidates: TaskDto[];
}

export async function getStart(userId: string, date: string, now = new Date()): Promise<StartDto> {
  const blocks = await prepareDay(userId, date);
  const day = toDbDate(date);
  const fromMin = date === todayIst(now) ? istMinutes(now) : 0;
  const scheduled = [...new Set(blocks.map((b) => b.taskId).filter((t): t is string => !!t))];

  const [entry, modes, user, overdueCount, habits, keyDates, nudges, candidates] =
    await Promise.all([
      prisma.dailyEntry.findUniqueOrThrow({ where: { userId_date: { userId, date: day } } }),
      weekdayModes(userId),
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { firstName: true } }),
      prisma.task.count({ where: { userId, completedAt: null, dueDate: { lt: day } } }),
      habitStatuses(userId, { today: date }),
      prisma.keyDate.findMany({
        where: { userId },
        select: { title: true, date: true, repeatsYearly: true },
      }),
      prisma.nudge.findMany({
        where: { userId, dismissedAt: null, actedAt: null, expiresAt: { gt: now } },
        orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
        take: BRIEF_ITEMS + 1,
        select: { id: true, kind: true, title: true, linkUrl: true },
      }),
      todayTasks(userId, date, { excludeIds: scheduled, limit: CANDIDATE_LIMIT }),
    ]);

  const fixed = blocks.find((b) => (b.locked || !b.movable) && b.endMin > fromMin && !b.doneAt);
  return {
    date,
    started: entry.dayStartedAt !== null,
    skipped: entry.dayStartSkipped,
    workMode: workModeForDate(date, modes, entry.workMode),
    brief: {
      firstName: user.firstName,
      firstFixed: fixed ? { title: fixed.title, startMin: fixed.startMin } : null,
      overdueCount,
      habitsDue: habits.filter((h) => h.dueToday && !h.doneToday).length,
      keyDatesToday: keyDates
        .filter((k) => nextOccurrence(fromDbDate(k.date), k.repeatsYearly, date) === date)
        .map((k) => k.title)
        .slice(0, BRIEF_ITEMS),
      // The "plan your day" nudge points here, so it isn't repeated in the brief.
      nudges: nudges
        .filter((n) => n.kind !== "empty_plan")
        .slice(0, BRIEF_ITEMS)
        .map(({ id, title, linkUrl }) => ({ id, title, linkUrl })),
    },
    oneThing: entry.oneThing,
    oneThingSuggestion: candidates[0]?.title ?? null,
    candidates,
  };
}

/** Finishes or skips "Plan your day". The first call sets the time; later calls keep it. */
export async function startDay(
  userId: string,
  date: string,
  input: StartDayInput,
  now = new Date(),
): Promise<{ started: true; skipped: boolean }> {
  const day = toDbDate(date);
  const entry = await prisma.dailyEntry.upsert({
    where: { userId_date: { userId, date: day } },
    create: { userId, date: day },
    update: {},
  });
  await prisma.$transaction([
    prisma.dailyEntry.updateMany({
      where: { id: entry.id, dayStartedAt: null },
      data: { dayStartedAt: now, dayStartSkipped: !!input.skip },
    }),
    ...(!input.skip && input.oneThing !== undefined
      ? [prisma.dailyEntry.update({ where: { id: entry.id }, data: { oneThing: input.oneThing } })]
      : []),
  ]);
  const fresh = await prisma.dailyEntry.findUniqueOrThrow({ where: { id: entry.id } });
  return { started: true, skipped: fresh.dayStartSkipped };
}
/** Whether today's "Plan your day" is still to do (the home page opens it). */
export async function needsDayStart(userId: string, now = new Date()): Promise<boolean> {
  const entry = await prisma.dailyEntry.findUnique({
    where: { userId_date: { userId, date: toDbDate(todayIst(now)) } },
    select: { dayStartedAt: true },
  });
  return !entry?.dayStartedAt;
}
