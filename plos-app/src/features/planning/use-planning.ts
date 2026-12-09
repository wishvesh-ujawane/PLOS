"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Task } from "@/features/tasks/use-tasks";
import type { BlockKind, WorkMode } from "@/lib/planning";
import { istMinutes } from "@/lib/dates";
import { apiFetch } from "@/lib/query";

/** Mirrors `BlockDto` (src/server/planning/service.ts, API §7.8). */
export interface Block {
  id: string;
  date: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
  done: boolean;
  source: "TEMPLATE" | "MANUAL" | "AI";
  taskId: string | null;
  habitId: string | null;
  projectId: string | null;
  notes: string | null;
  task: { id: string; title: string; pillarId: string | null; completed: boolean } | null;
  overlapsWith: string[];
  containerId: string | null;
}

export interface Day {
  date: string;
  workMode: WorkMode;
  edited: boolean;
  blocks: Block[];
  unscheduledTasks: Task[];
}

/** Mirrors `ProposalChange` (src/server/planning/proposals.ts, API §7.8). */
export interface ProposalChange {
  /** "place" adds a task block; "move" moves an existing movable block (AI re-plan). */
  type: "place" | "move";
  changeId: string;
  taskId: string | null;
  blockId: string | null;
  title: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
  containerId: string | null;
  reason: string;
  before: { startMin: number; endMin: number } | null;
}

export interface Proposal {
  proposalId: string | null;
  date: string;
  changes: ProposalChange[];
  unplaced: string[];
  aiStatus: "OK" | "RULES" | "FALLBACK";
}

export interface TemplateBlock {
  id: string;
  workMode: WorkMode;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
  habitId: string | null;
  projectId: string | null;
}

export const PLANNING_KEY = ["planning"] as const;
export const dayKey = (date: string) => [...PLANNING_KEY, "day", date] as const;

export function useDay(date: string) {
  return useQuery({
    queryKey: dayKey(date),
    queryFn: () => apiFetch<Day>(`/api/planning/days/${date}`),
  });
}

export function useTemplates(workMode: WorkMode) {
  return useQuery({
    queryKey: [...PLANNING_KEY, "templates", workMode],
    queryFn: () => apiFetch<TemplateBlock[]>(`/api/planning/templates?workMode=${workMode}`),
  });
}

/** After a planning change: the day, task lists and the dashboard all refresh. */
export function useRefreshPlanning() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: PLANNING_KEY }),
      client.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
}

/** Minutes since IST midnight, refreshed every minute while shown. */
export function useNowMinutes(enabled: boolean): number | undefined {
  const [now, setNow] = React.useState(() => istMinutes());
  React.useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(istMinutes()), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return enabled ? now : undefined;
}
