import "server-only";
import {
  addDays,
  formatDay,
  formatMinutes,
  fromDbDate,
  istDayRange,
  toDbDate,
  todayIst,
} from "@/lib/dates";
import { prisma } from "@/lib/db";
import { WORK_MODES, type WorkMode } from "@/lib/planning";
import { nextOccurrence } from "@/lib/relations";
import { listGoals } from "@/server/goals/service";
import { habitStatuses } from "@/server/habits/service";
import { describeWorkWeek, peakPeriod } from "./describe";

/**
 * "From your data" facts for the About me profile (PRD FR-PRF-02): rules over
 * module data, computed on read. Finance and health facts grow with their
 * module rebuilds (Phases 9 and 11).
 */
export interface Fact {
  code: string;
  text: string;
  link?: string;
}

export interface ProfileFacts {
  basics: Fact[];
  workStyle: Fact[];
  goals: Fact[];
  people: Fact[];
  patterns: Fact[];
  /** By pillar id. */
  pillars: Map<string, Fact[]>;
}

const MODE_NAMES: Record<WorkMode, string> = {
  WFH: "work from home",
  WFO: "work from office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};
const PATTERN_DAYS = 14;
const IST_OFFSET_MS = 330 * 60_000;

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

const hoursText = (minutes: number) =>
  minutes >= 60 ? `${Math.round((minutes / 60) * 10) / 10} h` : `${minutes} min`;

export async function computeFacts(userId: string, now = new Date()): Promise<ProfileFacts> {
  const today = todayIst(now);
  const weekAgo = istDayRange(addDays(today, -6)).start;
  const twoWeeksAgo = istDayRange(addDays(today, -(PATTERN_DAYS - 1))).start;
  const [
    user,
    templates,
    focus,
    goals,
    habits,
    pillars,
    people,
    keyDates,
    done,
    entries,
    openTasks,
    learning,
    events,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { workModeByWeekday: true } }),
    prisma.templateBlock.findMany({
      where: { userId },
      select: { workMode: true, startMin: true, endMin: true, kind: true },
    }),
    prisma.focus.findFirst({ where: { userId, status: "ACTIVE" }, select: { text: true } }),
    listGoals(userId),
    habitStatuses(userId),
    prisma.pillar.findMany({
      where: { userId },
      select: { id: true, score: true, nowText: true, targetText: true },
    }),
    prisma.person.count({ where: { userId, archivedAt: null } }),
    prisma.keyDate.findMany({
      where: { userId },
      select: { title: true, date: true, repeatsYearly: true },
    }),
    prisma.task.findMany({
      where: { userId, completedAt: { gte: twoWeeksAgo } },
      select: { completedAt: true, pillarId: true },
    }),
    prisma.dailyEntry.findMany({
      where: { userId, date: { gte: toDbDate(addDays(today, -(PATTERN_DAYS - 1))) } },
      select: { oneThing: true, oneThingDoneAt: true, dayStartSkipped: true },
    }),
    prisma.task.groupBy({
      by: ["pillarId"],
      where: { userId, completedAt: null },
      _count: { _all: true },
    }),
    prisma.learningItem.findMany({
      where: { userId, archivedAt: null, status: { in: ["ACTIVE", "PAUSED"] } },
      select: { title: true, pillarId: true, examDate: true },
    }),
    prisma.lifeEvent.findMany({
      where: { userId },
      orderBy: { date: "desc" },
      take: 20,
      select: { title: true, date: true, pillarId: true },
    }),
  ]);

  const day = (d: Date) => formatDay(fromDbDate(d), { today });
  const streak = (h: (typeof habits)[number]) => h.before + (h.doneToday ? 1 : 0);

  // Basics
  const basics: Fact[] = [
    {
      code: "work_week",
      text: `Work week: ${describeWorkWeek(user.workModeByWeekday as Record<string, string>)}`,
      link: "/settings/routine",
    },
  ];
  for (const mode of WORK_MODES) {
    const blocks = templates.filter((t) => t.workMode === mode);
    if (blocks.length === 0) continue;
    const start = Math.min(...blocks.map((b) => b.startMin));
    const end = Math.max(...blocks.map((b) => b.endMin));
    basics.push({
      code: `day_${mode.toLowerCase()}`,
      text: `A ${MODE_NAMES[mode]} day runs from ${formatMinutes(start)} to ${formatMinutes(end)}.`,
      link: "/settings/routine",
    });
  }
  if (focus) basics.push({ code: "focus", text: `90-day focus: ${focus.text}`, link: "/board" });
  if (events[0]) {
    basics.push({
      code: "life_event",
      text: `Latest life event: ${events[0].title} (${day(events[0].date)})`,
    });
  }

  // How I work best
  const workStyle: Fact[] = [];
  for (const mode of WORK_MODES) {
    const deep = templates.filter((t) => t.workMode === mode && t.kind === "DEEP_WORK");
    if (deep.length === 0) continue;
    const minutes = deep.reduce((n, b) => n + (b.endMin - b.startMin), 0);
    const longest = Math.max(...deep.map((b) => b.endMin - b.startMin));
    workStyle.push({
      code: `deep_${mode.toLowerCase()}`,
      text: `On ${MODE_NAMES[mode]} days you plan ${hoursText(minutes)} of deep work; the longest block is ${hoursText(longest)}.`,
      link: "/settings/routine",
    });
  }
  const peak = peakPeriod(
    done
      .filter((t) => t.completedAt)
      .map((t) => new Date(t.completedAt!.getTime() + IST_OFFSET_MS).getUTCHours()),
  );
  if (peak) workStyle.push({ code: "peak_time", text: `You finish most tasks in the ${peak}.` });
  const rituals = habits.filter((h) => h.habit.ritualType);
  if (rituals.length > 0) {
    workStyle.push({
      code: "rituals",
      text: `Rituals: ${rituals.map((h) => h.habit.title).join(", ")}`,
      link: "/habits",
    });
  }

  // Goals and priorities
  const open = goals.filter((g) => !g.completedAt && !g.archivedAt);
  const goalFacts: Fact[] = [
    ...(focus ? [{ code: "focus", text: `Focus for 90 days: ${focus.text}` }] : []),
    ...open.slice(0, 8).map((g) => ({
      code: "goal",
      text: `${g.title}: ${g.progress}%${g.status === "OFF_TRACK" ? " (off track)" : g.status === "AT_RISK" ? " (at risk)" : ""}`,
      link: "/goals",
    })),
  ];

  // People and dates
  const upcoming = keyDates
    .map((k) => ({
      title: k.title,
      next: nextOccurrence(fromDbDate(k.date), k.repeatsYearly, today),
    }))
    .filter((k): k is { title: string; next: string } => k.next !== null)
    .sort((a, b) => a.next.localeCompare(b.next))
    .slice(0, 5);
  const peopleFacts: Fact[] = [
    {
      code: "people",
      text: `${plural(people, "person")} in your relationships list.`,
      link: "/relations",
    },
    ...upcoming.map((k) => ({
      code: "key_date",
      text: `${k.title}: ${formatDay(k.next, { today })}`,
      link: "/relations",
    })),
  ];

  // Patterns over time
  const thisWeek = done.filter((t) => t.completedAt! >= weekAgo).length;
  const patterns: Fact[] = [
    {
      code: "tasks_trend",
      text: `${plural(thisWeek, "task")} finished in the last 7 days (${plural(done.length - thisWeek, "task")} the week before).`,
      link: "/tasks",
    },
  ];
  const withOneThing = entries.filter((e) => e.oneThing);
  if (withOneThing.length > 0) {
    patterns.push({
      code: "one_thing_rate",
      text: `One Thing done on ${withOneThing.filter((e) => e.oneThingDoneAt).length} of ${plural(withOneThing.length, "day")} it was set (last ${PATTERN_DAYS} days).`,
    });
  }
  const skipped = entries.filter((e) => e.dayStartSkipped).length;
  if (skipped > 0) {
    patterns.push({
      code: "plan_skips",
      text: `"Plan your day" skipped ${plural(skipped, "time")} in the last ${PATTERN_DAYS} days.`,
    });
  }
  const best = [...habits].sort((a, b) => streak(b) - streak(a))[0];
  if (best && streak(best) > 0) {
    patterns.push({
      code: "best_streak",
      text: `Longest running streak: ${best.habit.title}, ${plural(streak(best), "day")}.`,
      link: "/habits",
    });
  }
  const atRisk = habits.filter((h) => h.dueToday && !h.doneToday && h.before >= 3);
  if (atRisk.length > 0) {
    patterns.push({
      code: "streaks_at_risk",
      text: `Streaks at risk today: ${atRisk.map((h) => h.habit.title).join(", ")}.`,
      link: "/habits",
    });
  }

  // Per pillar
  const openByPillar = new Map(openTasks.map((t) => [t.pillarId, t._count._all]));
  const doneThisWeek = new Map<string, number>();
  for (const t of done) {
    if (t.pillarId && t.completedAt! >= weekAgo)
      doneThisWeek.set(t.pillarId, (doneThisWeek.get(t.pillarId) ?? 0) + 1);
  }
  const pillarFacts = new Map<string, Fact[]>();
  for (const p of pillars) {
    const list: Fact[] = [];
    if (p.score !== null) list.push({ code: "score", text: `Last rated ${p.score}/10.` });
    if (p.nowText) list.push({ code: "now", text: `Now: ${p.nowText}` });
    if (p.targetText) list.push({ code: "target", text: `Target: ${p.targetText}` });
    list.push({
      code: "tasks",
      text: `${plural(openByPillar.get(p.id) ?? 0, "open task")}, ${doneThisWeek.get(p.id) ?? 0} done this week.`,
    });
    for (const g of open.filter((g) => g.pillarId === p.id).slice(0, 3)) {
      list.push({ code: "goal", text: `Goal: ${g.title} (${g.progress}%)`, link: "/goals" });
    }
    for (const h of habits.filter((h) => h.habit.pillarId === p.id).slice(0, 3)) {
      list.push({
        code: "habit",
        text: `Habit: ${h.habit.title}, ${plural(streak(h), "day")} streak`,
        link: "/habits",
      });
    }
    for (const l of learning.filter((l) => l.pillarId === p.id).slice(0, 3)) {
      list.push({
        code: "learning",
        text: `Learning: ${l.title}${l.examDate ? `, exam ${day(l.examDate)}` : ""}`,
        link: "/learning",
      });
    }
    for (const e of events.filter((e) => e.pillarId === p.id).slice(0, 3)) {
      list.push({ code: "life_event", text: `Life event: ${e.title} (${day(e.date)})` });
    }
    pillarFacts.set(p.id, list);
  }

  return {
    basics,
    workStyle,
    goals: goalFacts,
    people: peopleFacts,
    patterns,
    pillars: pillarFacts,
  };
}
