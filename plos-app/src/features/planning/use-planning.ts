"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Task } from "@/features/tasks/use-tasks";
import type { BlockKind, WorkMode } from "@/lib/planning";
import { istMinutes } from "@/lib/dates";
import { apiFetch, queryKeys, refreshAfter } from "@/lib/query";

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
  /** Missing only in data saved by an older version. */
  updatedAt?: string;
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
  updatedAt?: string;
}

export const PLANNING_KEY = ["planning"] as const;
export const dayKey = (date: string) => queryKeys.planningDay(date);

/** What the edit of a day's block needs: where it is saved and how it is read again (API §3.5). */
export const savedDayBlock = (block: Block) => ({
  record: block,
  url: `/api/planning/blocks/${block.id}`,
  load: async () =>
    (await apiFetch<Day>(`/api/planning/days/${block.date}`)).blocks.find((b) => b.id === block.id),
});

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

export function useRefreshPlanning() {
  const client = useQueryClient();
  return () => refreshAfter(client, "planning");
}

function everyMinute(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000);
  return () => window.clearInterval(timer);
}

const getMinutes = () => istMinutes();
const noMinutes = () => undefined;

/**
 * Minutes since IST midnight, refreshed every minute while shown. Undefined while the
 * server renders and during hydration: its clock isn't the browser's.
 */
export function useNowMinutes(enabled: boolean): number | undefined {
  const now = React.useSyncExternalStore(everyMinute, getMinutes, noMinutes);
  return enabled ? now : undefined;
}
