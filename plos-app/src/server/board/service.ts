import "server-only";
import { istMinutes, todayIst } from "@/lib/dates";
import { nowAndNext } from "@/lib/planning";
import { listApprovals, type ApprovalDto } from "@/server/approvals/service";
import { getActiveFocus, listVisions, type FocusDto, type VisionDto } from "@/server/focus/service";
import { getEntry, type DailyEntryDto } from "@/server/journal/service";
import { listOpenNudges, type NudgeDto } from "@/server/nudges/service";
import { listPillars } from "@/server/pillars/service";
import { getDay, type BlockDto } from "@/server/planning/service";
import { needsDayStart } from "@/server/planning/start";
import { getRanking } from "@/server/ranking/service";
import type { RankedItem } from "@/server/ranking/rules";
import { upcomingKeyDates, type UpcomingKeyDate } from "@/server/relations/service";

/**
 * The Life Board in one request (PRD §7.1, API §7.3). Every section is read in
 * parallel; rules only until the AI phase (`aiStatus: "FALLBACK"`).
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
  /** Change since the last review; reviews arrive in Phase 11. */
  scoreDelta: number | null;
  headlineSignal: string | null;
  nextText: string | null;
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
  nowNextBlocks: BlockDto[];
  approvals: { count: number; top: ApprovalDto[] };
  pillars: PillarCard[];
  focus: FocusDto | null;
  visions: VisionDto[];
  keyDates: UpcomingKeyDate[];
  aiStatus: "OK" | "FALLBACK";
}

export async function getBoard(
  userId: string,
  date = todayIst(),
  now = new Date(),
): Promise<BoardDto> {
  const isToday = date === todayIst(now);
  // The day is created first: creating it updates the daily entry read below.
  const day = await getDay(userId, date);
  const [ranking, nudges, entry, approvals, pillars, focus, visions, keyDates, pending] =
    await Promise.all([
      getRanking(userId, date, now),
      listOpenNudges(userId, { limit: 50, now }),
      getEntry(userId, date),
      listApprovals(userId, { limit: APPROVAL_LIMIT }, now),
      listPillars(userId),
      getActiveFocus(userId),
      listVisions(userId),
      upcomingKeyDates(userId, KEY_DATE_DAYS, date),
      isToday ? needsDayStart(userId, now) : Promise.resolve(false),
    ]);

  const { now: current, next } = nowAndNext(day.blocks, isToday ? istMinutes(now) : 0);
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
    nowNextBlocks: [current, next].filter((b): b is BlockDto => b !== null),
    approvals: { count: approvals.total, top: approvals.items },
    pillars: pillars.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      icon: p.icon,
      score: p.score,
      scoreDelta: null,
      headlineSignal: headline.get(p.id) ?? null,
      nextText: p.nextText,
    })),
    focus,
    visions,
    keyDates: keyDates.slice(0, KEY_DATE_LIMIT),
    aiStatus: "FALLBACK",
  };
}
