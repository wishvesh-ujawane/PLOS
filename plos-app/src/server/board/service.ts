import "server-only";
import { todayIst } from "@/lib/dates";
import { runAfterResponse } from "@/lib/http";
import { aiStatusFor } from "@/server/ai/gateway";
import { listApprovals, type ApprovalDto } from "@/server/approvals/service";
import { backupOverdue, jobsStopped } from "@/server/jobs/status";
import { getActiveFocus, listVisions, type FocusDto, type VisionDto } from "@/server/focus/service";
import { secondIncome, type SecondIncome } from "@/server/businesses/service";
import { habitProgress, type HabitProgress } from "@/server/habits/service";
import { getEntry, type DailyEntryDto } from "@/server/journal/service";
import { recordBoardView } from "@/server/metrics/tracking";
import { listOpenNudges, type NudgeDto } from "@/server/nudges/service";
import { listPillars } from "@/server/pillars/service";
import { getDay, type BlockDto } from "@/server/planning/service";
import { needsDayStart } from "@/server/planning/start";
import { getRanking } from "@/server/ranking/service";
import type { RankedItem } from "@/server/ranking/rules";
import { upcomingKeyDates, type UpcomingKeyDate } from "@/server/relations/service";
import { scoreDeltas } from "@/server/reviews/service";
import { taskDayCounts } from "@/server/tasks/service";

/**
 * The Life Board in one request (PRD §7.1, API §7.3). Every section is read in
 * parallel. Reasons come from the stored ranking (AI-worded when available);
 * `aiStatus` is FALLBACK when the AI is off or its latest wording failed.
 */
const ALERT_LIMIT = 5;
const APPROVAL_LIMIT = 3;
const KEY_DATE_DAYS = 30;
const KEY_DATE_LIMIT = 5;

export interface PillarCard {
  id: string;
  key: string;
  name: string;
  icon: string;
  score: number | null;
  /** Change between the last two finalised weekly reviews. */
  scoreDelta: number | null;
  headlineSignal: string | null;
  nextText: string | null;
}

export interface BoardProgress {
  tasks: { done: number; total: number };
  overdue: number;
  /** Day-plan blocks, sleep left out. */
  blocks: { done: number; total: number };
  habits: { done: number; due: number; longestStreak: number };
  habitWeek: HabitProgress["week"];
}

export interface BoardDto {
  date: string;
  /** "Plan your day" still to do (FR-PLN-10). */
  dayStarted: boolean;
  alerts: NudgeDto[];
  alertCount: number;
  dailyEntry: DailyEntryDto | null;
  oneThingSuggestion: string | null;
  doNow: RankedItem[];
  today: RankedItem[];
  /** The whole day plan for the "Your day" rail (FR-BRD-11). */
  dayBlocks: BlockDto[];
  progress: BoardProgress;
  approvals: { count: number; top: ApprovalDto[] };
  pillars: PillarCard[];
  focus: FocusDto | null;
  visions: VisionDto[];
  keyDates: UpcomingKeyDate[];
  aiStatus: "OK" | "FALLBACK";
  /** Business income in the last 30 days vs the monthly target (FR-BIZ-06). */
  secondIncome: SecondIncome;
  /** No scheduler tick for 30 minutes after ticks had been running (ARCHITECTURE §14). */
  jobsStopped: boolean;
  /** No database backup recorded in 35 days while the scheduler runs (PRD §8.6). */
  backupOverdue: boolean;
}

export async function getBoard(
  userId: string,
  date = todayIst(),
  now = new Date(),
): Promise<BoardDto> {
  const isToday = date === todayIst(now);
  // The day is created first: creating it updates the daily entry read below.
  const day = await getDay(userId, date);
  const [
    ranking,
    nudges,
    entry,
    approvals,
    pillars,
    focus,
    visions,
    keyDates,
    pending,
    tasks,
    habits,
    aiStatus,
    deltas,
    income,
    stopped,
    noBackup,
  ] = await Promise.all([
    getRanking(userId, date, now),
    listOpenNudges(userId, { limit: 50, now }),
    getEntry(userId, date),
    listApprovals(userId, { limit: APPROVAL_LIMIT }, now),
    listPillars(userId),
    getActiveFocus(userId),
    listVisions(userId),
    upcomingKeyDates(userId, KEY_DATE_DAYS, date),
    isToday ? needsDayStart(userId, now) : Promise.resolve(false),
    taskDayCounts(userId, date),
    habitProgress(userId, date),
    aiStatusFor(userId, "ranking_wording", "small", now),
    scoreDeltas(userId),
    secondIncome(userId, date),
    jobsStopped(now),
    backupOverdue(now),
  ]);

  const planned = day.blocks.filter((b) => b.kind !== "SLEEP");
  if (isToday) {
    const shown = [...ranking.doNow, ...ranking.today].filter((i) => i.kind === "TASK");
    await runAfterResponse(() =>
      recordBoardView(
        userId,
        date,
        shown.map((i) => i.refId),
        now,
      ),
    );
  }
  const headline = new Map<string, string>();
  for (const n of nudges.items) {
    if (n.pillarId && !headline.has(n.pillarId)) headline.set(n.pillarId, n.title);
  }

  return {
    date,
    dayStarted: !pending,
    alerts: nudges.items.slice(0, ALERT_LIMIT),
    alertCount: nudges.total,
    dailyEntry: entry,
    oneThingSuggestion: entry?.oneThing ? null : (ranking.doNow[0]?.title ?? null),
    doNow: ranking.doNow,
    today: ranking.today,
    dayBlocks: [...day.blocks].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin),
    progress: {
      tasks: { done: tasks.done, total: tasks.done + tasks.open },
      overdue: tasks.overdue,
      blocks: { done: planned.filter((b) => b.done).length, total: planned.length },
      habits: { done: habits.done, due: habits.due, longestStreak: habits.longestStreak },
      habitWeek: habits.week,
    },
    approvals: { count: approvals.total, top: approvals.items },
    pillars: pillars.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      icon: p.icon,
      score: p.score,
      scoreDelta: deltas.get(p.id) ?? null,
      headlineSignal: headline.get(p.id) ?? null,
      nextText: p.nextText,
    })),
    focus,
    visions,
    keyDates: keyDates.slice(0, KEY_DATE_LIMIT),
    aiStatus,
    secondIncome: income,
    jobsStopped: stopped,
    backupOverdue: noBackup,
  };
}
