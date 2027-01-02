import "server-only";
import { formatMinutes, fromDbDate, istMinutes, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { runAfterResponse } from "@/lib/http";
import { titleForAi } from "@/lib/notes";
import { workModeForDate, type WorkMode } from "@/lib/planning";
import { nextOccurrence } from "@/lib/relations";
import type { StartDayInput } from "@/lib/validations/planning";
import { isAiConfigured } from "@/server/ai/gateway";
import { habitStatuses } from "@/server/habits/service";
import { writeMorningBrief, type BriefFacts } from "@/server/ranking/ai";
import { getRanking, type DayRanking } from "@/server/ranking/service";
import { todayTasks, type TaskDto } from "@/server/tasks/service";
import { prepareDay, weekdayModes } from "./service";

/**
 * "Plan your day" (PRD FR-PLN-10): the morning brief and the data for its four
 * steps, and finishing or skipping it. The brief's facts come from rules; the
 * AI-written summary (Phase 10.6) is stored with the day's ranking.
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
  /** AI-written summary; null until the AI has written one (the facts still show). */
  summary: string | null;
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

/** The start data; a missing AI summary for today is written after the response. */
export async function getStart(userId: string, date: string, now = new Date()): Promise<StartDto> {
  const dto = await loadStart(userId, date, now);
  if (!dto.brief.summary && date === todayIst(now) && isAiConfigured()) {
    await runAfterResponse(async () => {
      await ensureMorningBrief(userId, date, now, dto);
    });
  }
  return dto;
}

async function loadStart(userId: string, date: string, now: Date): Promise<StartDto> {
  const blocks = await prepareDay(userId, date);
  const day = toDbDate(date);
  const fromMin = date === todayIst(now) ? istMinutes(now) : 0;
  const scheduled = [...new Set(blocks.map((b) => b.taskId).filter((t): t is string => !!t))];

  const [entry, modes, user, overdueCount, habits, keyDates, nudges, candidates, ranking] =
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
      prisma.dailyRanking.findUnique({
        where: { userId_date: { userId, date: day } },
        select: { brief: true },
      }),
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
      summary: ranking?.brief ?? null,
    },
    oneThing: entry.oneThing,
    oneThingSuggestion: candidates[0]?.title ?? null,
    candidates,
  };
}

/** Pure: what the morning brief may mention (no money amounts or health values). */
export function briefFacts(start: StartDto, ranking: DayRanking): BriefFacts {
  return {
    dayType: start.workMode,
    firstFixed: start.brief.firstFixed
      ? {
          title: start.brief.firstFixed.title,
          time: formatMinutes(start.brief.firstFixed.startMin),
        }
      : null,
    overdueCount: start.brief.overdueCount,
    habitsDue: start.brief.habitsDue,
    keyDatesToday: start.brief.keyDatesToday,
    nudges: start.brief.nudges.map((n) => titleForAi(n.title, n.linkUrl)),
    oneThing: start.oneThing ?? start.oneThingSuggestion,
    topItems: [...ranking.doNow, ...ranking.today]
      .slice(0, BRIEF_ITEMS)
      .map((i) => ({ title: titleForAi(i.title, i.linkUrl), reason: i.reason })),
  };
}

/** Writes today's AI summary if there isn't one yet (morning job, or the first open). */
export async function ensureMorningBrief(
  userId: string,
  date: string,
  now = new Date(),
  loaded?: StartDto,
): Promise<string | null> {
  const start = loaded ?? (await loadStart(userId, date, now));
  if (start.brief.summary) return start.brief.summary;
  const ranking = await getRanking(userId, date, now);
  return writeMorningBrief(userId, date, briefFacts(start, ranking));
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
