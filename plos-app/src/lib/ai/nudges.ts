/**
 * PLOS Nudge Engine — proactive insight detectors.
 *
 * Each detector is a pure function: queries the DB read-only and returns
 * `NudgeDraft[]`. No persistence happens in a detector — the orchestrator
 * `generateNudges()` is responsible for dedupe + insert + (optional) AI
 * rephrase.
 *
 * Design rules:
 *  - Detectors must be cheap (single indexed query, no loops over hundreds
 *    of rows).
 *  - Detectors must be deterministic for a given (userId, day) pair so
 *    re-runs are idempotent — dedupe is keyed on (userId, kind, entityId).
 *  - AI rephrase is best-effort and silent. The engine ships meaningful
 *    nudges with zero AI providers configured.
 */
import { prisma } from "@/lib/db";
import type { NudgeKind, NudgeSeverity, NudgeSource } from "@prisma/client";
import { complete, AiUnavailableError } from "./index";

export interface NudgeDraft {
  kind: NudgeKind;
  severity: NudgeSeverity;
  title: string;
  body: string;
  linkUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  /** Optional expiry — defaults to end-of-day if unset. */
  expiresAt?: Date | null;
}

// ─── Time helpers ────────────────────────────────────────────────────────────

function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function daysAgoUtc(n: number): Date {
  return new Date(todayUtc().getTime() - n * 86400_000);
}

function endOfTodayUtc(): Date {
  return new Date(todayUtc().getTime() + 86400_000 - 1);
}

function daysSince(d: Date): number {
  return Math.floor((Date.now() - d.getTime()) / 86400_000);
}

// ─── Detectors ───────────────────────────────────────────────────────────────

const STALE_GOAL_DAYS = 7;
const STREAK_THRESHOLD = 3;
const OVERDUE_ALERT_COUNT = 3;

/** Active goals untouched for STALE_GOAL_DAYS. One nudge per goal. */
export async function detectStaleGoals(userId: string): Promise<NudgeDraft[]> {
  const cutoff = daysAgoUtc(STALE_GOAL_DAYS);
  const goals = await prisma.goal.findMany({
    where: {
      userId,
      archivedAt: null,
      completedAt: null,
      updatedAt: { lt: cutoff },
    },
    orderBy: { updatedAt: "asc" },
    take: 5,
    select: { id: true, title: true, updatedAt: true, progress: true },
  });

  return goals.map<NudgeDraft>((g) => ({
    kind: "STALE_GOAL",
    severity: "WARN",
    title: `Goal "${g.title}" has been quiet`,
    body: `No movement on this goal in ${daysSince(g.updatedAt)} days. It's at ${g.progress}% — what's the next small step?`,
    linkUrl: `/goals`,
    entityType: "goal",
    entityId: g.id,
  }));
}

/**
 * Habits that had a >=STREAK_THRESHOLD-day streak yesterday but no log today.
 * Only surfaces after 18:00 local-ish (afternoon-onwards) — earlier in the
 * day the user could still complete it. We approximate "afternoon" via UTC
 * hour >= 12 which works well enough for a personal app.
 */
export async function detectBrokenStreaks(userId: string): Promise<NudgeDraft[]> {
  // Only fire later in the day so we don't nag at 6am.
  if (new Date().getUTCHours() < 12) return [];

  const today = todayUtc();
  const habits = await prisma.habit.findMany({
    where: { userId, archivedAt: null },
    select: {
      id: true,
      title: true,
      logs: {
        where: { date: { gte: daysAgoUtc(STREAK_THRESHOLD + 2) } },
        orderBy: { date: "desc" },
        select: { date: true, completed: true },
      },
    },
  });

  const drafts: NudgeDraft[] = [];
  for (const h of habits) {
    const completedToday = h.logs.some(
      (l) => l.completed && l.date.getTime() === today.getTime(),
    );
    if (completedToday) continue;

    // Count consecutive completed days ending yesterday.
    let streak = 0;
    for (let i = 1; i <= STREAK_THRESHOLD + 1; i++) {
      const day = new Date(today.getTime() - i * 86400_000);
      const hit = h.logs.find(
        (l) => l.completed && l.date.getTime() === day.getTime(),
      );
      if (!hit) break;
      streak++;
    }
    if (streak >= STREAK_THRESHOLD) {
      drafts.push({
        kind: "BROKEN_STREAK",
        severity: "WARN",
        title: `${streak}-day streak on the line: ${h.title}`,
        body: `You've kept "${h.title}" going for ${streak} days in a row. A quick check-in today keeps the chain alive.`,
        linkUrl: `/habits`,
        entityType: "habit",
        entityId: h.id,
      });
    }
  }
  return drafts;
}

/** Rollup nudge when overdue P1/P2 tasks pile up. */
export async function detectOverdueTasks(userId: string): Promise<NudgeDraft[]> {
  const today = todayUtc();
  const count = await prisma.task.count({
    where: {
      userId,
      completed: false,
      dueDate: { lt: today },
      priority: { in: ["P1", "P2"] },
    },
  });
  if (count < OVERDUE_ALERT_COUNT) return [];

  return [
    {
      kind: "OVERDUE_TASKS",
      severity: count >= 5 ? "ALERT" : "WARN",
      title: `${count} high-priority tasks are overdue`,
      body: `You have ${count} P1/P2 tasks past their due date. Triage now — bump, drop, or commit.`,
      linkUrl: `/tasks?view=OVERDUE`,
      entityType: "task",
      entityId: null,
    },
  ];
}

/** Today has no plan: no top priorities AND no time blocks. */
export async function detectEmptyPlan(userId: string): Promise<NudgeDraft[]> {
  const today = todayUtc();
  const [plan, blockCount] = await Promise.all([
    prisma.dailyPlan.findUnique({
      where: { userId_date: { userId, date: today } },
      select: { topPriorities: true },
    }),
    prisma.timeBlock.count({ where: { userId, date: today } }),
  ]);

  const priorities = Array.isArray(plan?.topPriorities) ? plan!.topPriorities : [];
  const hasPriorities = priorities.length > 0;
  if (hasPriorities || blockCount > 0) return [];

  return [
    {
      kind: "EMPTY_PLAN",
      severity: "INFO",
      title: "Today's plan is empty",
      body: "No top priorities and no time blocks for today. Take 2 minutes to set your top 3 — your future self will thank you.",
      linkUrl: `/planning`,
      entityType: "plan",
      entityId: null,
    },
  ];
}

/** Morning brief — one personalised summary on the first run of the day. */
export async function detectMorningBrief(userId: string): Promise<NudgeDraft[]> {
  const today = todayUtc();
  // Only generate in the morning window.
  const hour = new Date().getUTCHours();
  if (hour >= 12) return [];

  const [openTasks, todayTasks, activeGoals] = await Promise.all([
    prisma.task.count({ where: { userId, completed: false } }),
    prisma.task.count({ where: { userId, completed: false, todayFlag: true } }),
    prisma.goal.count({
      where: { userId, archivedAt: null, completedAt: null },
    }),
  ]);

  const parts: string[] = [];
  if (todayTasks > 0) parts.push(`${todayTasks} task${todayTasks === 1 ? "" : "s"} flagged for today`);
  if (openTasks > 0) parts.push(`${openTasks} open in total`);
  if (activeGoals > 0) parts.push(`${activeGoals} active goal${activeGoals === 1 ? "" : "s"}`);

  const summary = parts.length
    ? parts.join(" \u00b7 ")
    : "Clean slate. Decide what matters most today.";

  return [
    {
      kind: "MORNING_BRIEF",
      severity: "INFO",
      title: "Good morning",
      body: summary,
      linkUrl: `/dashboard`,
      entityType: null,
      entityId: null,
      // Brief expires at end of day so tomorrow gets a fresh one.
      expiresAt: endOfTodayUtc(),
    },
  ];
}

// ─── Orchestrator ────────────────────────────────────────────────────────────

const REPHRASE_SYSTEM = `You are PLOS, a warm and concise personal-life AI.
Rewrite the user's nudge in 1-2 short sentences. Keep it specific, kind, and
action-oriented. Never add new facts. Never add emojis. Never use the word
"nudge". Return only the rewritten text — no preamble, no quotes.`;

async function rephrase(draft: NudgeDraft): Promise<{ body: string; source: NudgeSource }> {
  try {
    // ADL #34: nudges currently use the server-default provider chain
    // (no per-user override). When Vercel-side nudge cron lands we may want
    // to respect User.aiProvider — fetch it from draft.userId and pass as
    // the second arg to complete().
    const res = await complete({
      system: REPHRASE_SYSTEM,
      messages: [
        {
          role: "user",
          content: `Title: ${draft.title}\nBody: ${draft.body}\n\nRewrite the body.`,
        },
      ],
      maxOutputTokens: 120,
      temperature: 0.4,
    });
    const text = (res.text || "").trim();
    if (text.length === 0 || text.length > 400) {
      return { body: draft.body, source: "SYSTEM" };
    }
    return { body: text, source: "AI" };
  } catch (err) {
    if (!(err instanceof AiUnavailableError)) {
      console.warn("[nudges] AI rephrase failed, using template:", err);
    }
    return { body: draft.body, source: "SYSTEM" };
  }
}

export interface GenerateOptions {
  /** When true, skip AI rephrase entirely. Default false. */
  skipAi?: boolean;
}

export interface GenerateResult {
  created: number;
  skipped: number;
  total: number;
}

/**
 * Run every detector for a user, dedupe against existing non-dismissed rows
 * keyed on (kind, entityId), persist the new ones (with optional AI polish),
 * and return a count summary.
 */
export async function generateNudges(
  userId: string,
  opts: GenerateOptions = {},
): Promise<GenerateResult> {
  const drafts: NudgeDraft[] = (
    await Promise.all([
      detectStaleGoals(userId),
      detectBrokenStreaks(userId),
      detectOverdueTasks(userId),
      detectEmptyPlan(userId),
      detectMorningBrief(userId),
    ])
  ).flat();

  if (drafts.length === 0) return { created: 0, skipped: 0, total: 0 };

  // Pull existing active rows once and dedupe in memory.
  const existing = await prisma.nudge.findMany({
    where: { userId, dismissedAt: null },
    select: { kind: true, entityId: true },
  });
  const seen = new Set(existing.map((n) => `${n.kind}::${n.entityId ?? ""}`));

  let created = 0;
  let skipped = 0;

  for (const d of drafts) {
    const key = `${d.kind}::${d.entityId ?? ""}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }

    const polish = opts.skipAi
      ? { body: d.body, source: "SYSTEM" as NudgeSource }
      : await rephrase(d);

    await prisma.nudge.create({
      data: {
        userId,
        kind: d.kind,
        severity: d.severity,
        source: polish.source,
        title: d.title,
        body: polish.body,
        linkUrl: d.linkUrl ?? null,
        entityType: d.entityType ?? null,
        entityId: d.entityId ?? null,
        expiresAt: d.expiresAt ?? null,
      },
    });
    seen.add(key);
    created++;
  }

  return { created, skipped, total: drafts.length };
}
