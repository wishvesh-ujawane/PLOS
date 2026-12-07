"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetchList } from "@/lib/query";

export interface Approval {
  id: string;
  kind: "ACTION";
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
    queryKey: [...APPROVALS_KEY, "list", limit],
    queryFn: async () => {
      const { data, meta } = await apiFetchList<Approval[]>(`/api/approvals?limit=${limit}`);
      return { items: data, total: typeof meta.total === "number" ? meta.total : data.length };
    },
  });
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

export function eyebrowFor(a: Approval): string {
  return EYEBROWS[a.approvalType];
}
