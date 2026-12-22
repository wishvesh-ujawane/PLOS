import { istMinutes, todayIst, weekStart } from "@/lib/dates";
import { REVIEW_DRAFT_FROM_MINUTES, isSunday } from "@/lib/reviews";

/**
 * Pure scheduling rules for the scheduler tick (every 15 minutes; ARCHITECTURE §5.6, AD1). A job
 * is "due" when it has a run key for this moment; the key names the period, so
 * a job runs at most once per key however many ticks arrive.
 */
export interface JobContext {
  now: Date;
  /** IST calendar day of `now`. */
  today: string;
  /** Minutes since IST midnight. */
  minutesIst: number;
}

export const MAX_ATTEMPTS = 3;
/** A RUNNING row older than this is treated as crashed (function limit is 300 s). */
export const STALE_RUN_MS = 10 * 60 * 1000;
/** Daily upkeep runs on the first tick after 3:00 AM IST. */
export const UPKEEP_FROM_MINUTES = 3 * 60;

export function jobContext(now: Date): JobContext {
  return { now, today: todayIst(now), minutesIst: istMinutes(now) };
}

/** `tick:2026-12-07T10:05Z`: the 5-minute UTC slot of the tick. */
export function tickKey(now: Date): string {
  const slot = new Date(Math.floor(now.getTime() / 300_000) * 300_000);
  return `tick:${slot.toISOString().slice(0, 16)}Z`;
}

export function upkeepKey(ctx: JobContext): string | null {
  return ctx.minutesIst >= UPKEEP_FROM_MINUTES ? `upkeep:${ctx.today}` : null;
}

/** F2: idle chats are archived once a day, with the upkeep. */
export function chatArchiveKey(ctx: JobContext): string | null {
  return ctx.minutesIst >= UPKEEP_FROM_MINUTES ? `chat_archive:${ctx.today}` : null;
}

/** The backup reminder is looked at once a day per user, with the upkeep. */
export function backupTaskKey(ctx: JobContext, userId: string): string | null {
  return ctx.minutesIst >= UPKEEP_FROM_MINUTES ? `backup_task:${userId}:${ctx.today}` : null;
}

/** Hourly per user: `nudges:{userId}:{date}T{HH}` (IST hour). */
export function nudgesKey(ctx: JobContext, userId: string): string {
  const hour = String(Math.floor(ctx.minutesIst / 60)).padStart(2, "0");
  return `nudges:${userId}:${ctx.today}T${hour}`;
}

/** Hourly per user: unrecorded doses past 2 hours become MISSED (DATABASE §8.7). */
export function dosesKey(ctx: JobContext, userId: string): string {
  const hour = String(Math.floor(ctx.minutesIst / 60)).padStart(2, "0");
  return `doses:${userId}:${ctx.today}T${hour}`;
}

/** The morning job (ranking, AI wording, brief) runs once per user and day, from 6:00 AM IST. */
export const MORNING_FROM_MINUTES = 6 * 60;

export function morningKey(ctx: JobContext, userId: string): string | null {
  return ctx.minutesIst >= MORNING_FROM_MINUTES ? `morning:${userId}:${ctx.today}` : null;
}

/** The AI profile rewrite runs nightly from 2:00 AM IST (PRD §8.5, FR-PRF-03). */
export const PROFILE_FROM_MINUTES = 2 * 60;

export function profileKey(ctx: JobContext, userId: string): string | null {
  return ctx.minutesIst >= PROFILE_FROM_MINUTES ? `profile:${userId}:${ctx.today}` : null;
}

/** The weekly review draft is written on Sundays from 5:00 PM IST (PRD §8.5). */
export function reviewDraftKey(ctx: JobContext, userId: string): string | null {
  if (!isSunday(ctx.today) || ctx.minutesIst < REVIEW_DRAFT_FROM_MINUTES) return null;
  return `review_draft:${userId}:${weekStart(ctx.today)}`;
}

/**
 * Notification dispatch runs on every tick for each user (ARCHITECTURE §5.7):
 * `notify:{userId}:{5-minute slot}`. Each notification has its own log key,
 * so a slot that runs twice still sends nothing twice.
 */
export function notifyKey(ctx: JobContext, userId: string): string {
  return `notify:${userId}:${tickKey(ctx.now).slice("tick:".length)}`;
}

export interface RunState {
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  attempts: number;
  startedAt: Date;
}

/** Whether an existing run may be claimed again: failed, or crashed while running, with attempts left. */
export function canRetry(run: RunState, now: Date): boolean {
  if (run.attempts >= MAX_ATTEMPTS) return false;
  if (run.status === "FAILED") return true;
  return run.status === "RUNNING" && now.getTime() - run.startedAt.getTime() > STALE_RUN_MS;
}
