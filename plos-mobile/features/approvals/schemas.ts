import type { Approval } from "@/features/approvals/use-approvals";
import { diffDays, todayIst } from "@/lib/dates";
import { z } from "zod";

/** Approvals (API §7.16), checked on arrival and typed against the web's DTO. */
export const approvalSchema: z.ZodType<Approval> = z.object({
  id: z.string(),
  kind: z.enum(["ACTION", "MEMORY"]),
  type: z.string(),
  approvalType: z.enum(["TASK", "GOAL", "MEMORY", "MONEY", "HEALTH", "PEOPLE", "PLANNING"]),
  title: z.string(),
  proposal: z.record(z.string(), z.unknown()),
  reason: z.string().nullable(),
  source: z.object({ type: z.string(), id: z.string().nullable(), link: z.string().nullable() }),
  expiresAt: z.string(),
  createdAt: z.string(),
});

export const approvalListSchema = z.array(approvalSchema);
export type { Approval };

/*
 * Wording kept in step with the web's features/approvals/use-approvals.ts
 * (its helpers live in a hooks file, which the app may only read types from).
 */
const SOURCE_LABELS: Record<string, string> = {
  CHAT_MESSAGE: "Chat",
  JOURNAL: "Journal",
  DAILY_ENTRY: "Daily check-in",
  REVIEW: "Weekly review",
  PROFILE_IMPORT: "Profile import",
  IMPORT_BATCH: "Import",
  JOB: "Morning brief",
  MANUAL: "You",
  LIFE_EVENT: "Life event",
  COACH: "Coach",
  GOAL_PLAN: "Goal plan",
  ROUTINE: "Routine suggestions",
  INBOX: "Inbox note",
};

export function sourceLabel(type: string): string {
  return SOURCE_LABELS[type] ?? "PLOS";
}

const EYEBROWS: Record<Approval["approvalType"], string> = {
  TASK: "New task",
  MONEY: "Spending task",
  HEALTH: "Health task",
  PEOPLE: "Task about someone",
  GOAL: "New goal",
  MEMORY: "Memory",
  PLANNING: "Plan change",
};

const TYPE_EYEBROWS: Record<string, string> = {
  "goal_criterion.create": "Goal: done when",
  "habit.create": "New habit",
  "habit.step": "New habit",
  "routine.block": "Routine change",
  "note.create": "New note",
};

export function eyebrowFor(a: Approval): string {
  if (a.type === "task.create" && typeof a.proposal.goalId === "string") {
    return typeof a.proposal.dueDate === "string" && a.proposal.repeatRule === undefined
      ? "Goal milestone"
      : "Goal task";
  }
  if (a.type === "note.create" && a.proposal.kind === "DECISION") return "New decision";
  return TYPE_EYEBROWS[a.type] ?? EYEBROWS[a.approvalType];
}

/**
 * Money, health and people: read in full on the Approvals screen before approving
 * (PRD FR-APR-03). The web's rule of the same name. Pure.
 */
export function needsReview(a: Pick<Approval, "approvalType">): boolean {
  return ["MONEY", "HEALTH", "PEOPLE"].includes(a.approvalType);
}

/** The proposal to open when `id` leaves the list: the next one, else the one before. Pure. */
export function nextAfter(items: readonly { id: string }[], id: string): string | null {
  const at = items.findIndex((a) => a.id === id);
  return at < 0 ? null : ((items[at + 1] ?? items[at - 1])?.id ?? null);
}

/** "Expires today", "Expires in 3 days"; soon when 2 days or fewer remain. */
export function expiry(
  expiresAt: string,
  now: Date = new Date(),
): { label: string; soon: boolean } {
  const days = diffDays(todayIst(now), todayIst(new Date(expiresAt)));
  const label =
    days <= 0 ? "Expires today" : days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
  return { label, soon: days <= 2 };
}
