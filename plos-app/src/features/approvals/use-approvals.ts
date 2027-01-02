"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetchList, queryKeys, refreshAfter } from "@/lib/query";

export interface Approval {
  id: string;
  kind: "ACTION" | "MEMORY";
  type: string;
  approvalType: "TASK" | "GOAL" | "MEMORY" | "MONEY" | "HEALTH" | "PEOPLE" | "PLANNING";
  title: string;
  proposal: Record<string, unknown>;
  reason: string | null;
  source: { type: string; id: string | null; link: string | null };
  expiresAt: string;
  createdAt: string;
}

export const APPROVALS_KEY = ["approvals"] as const;

/** Pending approvals; `total` feeds the navigation count badge and the Board panel. */
export function useApprovals(limit = 50) {
  return useQuery({
    queryKey: queryKeys.approvals(limit),
    queryFn: async () => {
      const { data, meta } = await apiFetchList<Approval[]>(`/api/approvals?limit=${limit}`);
      return { items: data, total: typeof meta.total === "number" ? meta.total : data.length };
    },
  });
}

/** After a decision: an approved proposal can create a task, goal, habit, plan block or person. */
export function useRefreshApprovals() {
  const client = useQueryClient();
  return () => refreshAfter(client, "approvals");
}

export function useApprovalCount(): number {
  return useApprovals(3).data?.total ?? 0;
}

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

/** Action types that read better with their own label than their approval group's (R2a). */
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

/** Where an approved proposal's Library item opens (B-09); nothing for other kinds. */
export function libraryLink(target: { type: string; id: string } | null): string | null {
  return target?.type === "note" ? `/library?item=${target.id}` : null;
}

/** Money, health and people: read in full on the Approvals page before approving (FR-APR-03). */
export function needsReview(a: Pick<Approval, "approvalType">): boolean {
  return ["MONEY", "HEALTH", "PEOPLE"].includes(a.approvalType);
}

/** Endpoints for one approval: AI actions and pending memories are decided separately (API §7.16). */
export function decisionUrl(a: Pick<Approval, "id" | "kind">, decision: "approve" | "reject") {
  return a.kind === "MEMORY"
    ? `/api/memories/${a.id}/${decision}`
    : `/api/ai-actions/${a.id}/${decision}`;
}

/** The text the owner can edit before approving: a memory's content or an action's title. */
export function editableField(a: Pick<Approval, "kind">): "content" | "title" {
  return a.kind === "MEMORY" ? "content" : "title";
}
