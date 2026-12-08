"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/fetcher";
import type {
  BlockKind,
  BlockSource,
  TemplateSlot,
  TimeBlockCreateInput,
  TimeBlockUpdateInput,
  TemplateUpsertInput,
  GenerateDayInput,
  ReplanInput,
} from "@/lib/validations/timeBlock";
import type { WorkMode } from "@/lib/validations/habit";
import type {
  PlanProposal,
  PlanProposeRequest,
  PlanAcceptRequest,
  PlanRangeRequest,
} from "@/lib/validations/planner";

export type { BlockKind, BlockSource, TemplateSlot, WorkMode };
export type { PlanProposal, PlanProposalBlock } from "@/lib/validations/planner";

export interface TimeBlockItem {
  id: string;
  date: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  color: string | null;
  notes: string | null;
  flex: boolean;
  locked: boolean;
  completed: boolean;
  source: BlockSource;
  projectId: string | null;
  taskId: string | null;
  habitId: string | null;
  templateSlotId: string | null;
  project: { id: string; title: string; emoji: string | null; color: string | null } | null;
  task: { id: string; title: string; completedAt: string | null } | null;
  habit: { id: string; title: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateItem {
  id?: string;
  workMode: WorkMode;
  slots: TemplateSlot[];
  isDefault: boolean;
  isStarter?: boolean; // true when fallback default returned (no row in DB yet)
}

/* -------------------------------------------------------------------------- */
/* Blocks for a day                                                            */
/* -------------------------------------------------------------------------- */

export function useTimeBlocks(date: string) {
  return useQuery({
    queryKey: ["time-blocks", date],
    queryFn: () => api<TimeBlockItem[]>(`/api/time-blocks?date=${date}`),
    enabled: !!date,
  });
}

export function useCreateTimeBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TimeBlockCreateInput) =>
      api<TimeBlockItem>("/api/time-blocks", { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-blocks"] });
      qc.invalidateQueries({ queryKey: ["planning-day"] });
    },
  });
}

export function useUpdateTimeBlock(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TimeBlockUpdateInput) =>
      api<TimeBlockItem>(`/api/time-blocks/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-blocks"] });
      qc.invalidateQueries({ queryKey: ["planning-day"] });
    },
  });
}

export function useDeleteTimeBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/time-blocks/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-blocks"] });
      qc.invalidateQueries({ queryKey: ["planning-day"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Templates                                                                   */
/* -------------------------------------------------------------------------- */

export function useTemplate(mode: WorkMode | null) {
  return useQuery({
    queryKey: ["time-block-template", mode],
    queryFn: () => api<TemplateItem>(`/api/time-blocks/templates?mode=${mode}`),
    enabled: !!mode,
  });
}

export function useAllTemplates() {
  return useQuery({
    queryKey: ["time-block-templates"],
    queryFn: () => api<TemplateItem[]>("/api/time-blocks/templates"),
  });
}

export function useUpsertTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TemplateUpsertInput) =>
      api<TemplateItem>("/api/time-blocks/templates", { method: "PUT", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["time-block-template"] });
      qc.invalidateQueries({ queryKey: ["time-block-templates"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Generate & re-plan                                                          */
/* -------------------------------------------------------------------------- */

export function useGenerateDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: GenerateDayInput) =>
      api<{ created: number; workMode: WorkMode }>("/api/time-blocks/generate", {
        method: "POST",
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["time-blocks"] }),
  });
}

export function useReplanDay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReplanInput) =>
      api<{ committed: boolean; kept: number; shifted: number; dropped: number }>(
        "/api/time-blocks/replan",
        { method: "POST", body: input },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["time-blocks"] }),
  });
}

/* -------------------------------------------------------------------------- */
/* AI Day Planner (ADL #25)                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Asks the AI to propose a day plan. Returns the proposal — caller is
 * responsible for showing the review UI and posting the user-approved
 * subset via useAcceptAiPlan. NEVER writes to the DB.
 */
export function useProposeAiPlan() {
  return useMutation({
    mutationFn: (input: PlanProposeRequest) =>
      api<{ proposal: PlanProposal }>("/api/daily-plan/ai-propose", {
        method: "POST",
        body: input,
      }),
  });
}

/**
 * Commits the user-approved subset of an AI plan. Invalidates the day's
 * time-blocks on success so the timeline re-renders with the new blocks.
 */
export function useAcceptAiPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PlanAcceptRequest) =>
      api<{ created: number; deleted: number }>("/api/daily-plan/ai-accept", {
        method: "POST",
        body: input,
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["time-blocks", vars.date] });
      qc.invalidateQueries({ queryKey: ["time-blocks"] });
    },
  });
}

/**
 * Asks the AI to propose a multi-day plan (max 7 days). Returns one
 * PlanProposal per day. Days that fail LLM validation come back with
 * empty `blocks` + a note in `notes`. Read-only — caller posts the
 * accepted subset to useAcceptAiPlan per day.
 */
export function useProposeAiPlanRange() {
  return useMutation({
    mutationFn: (input: PlanRangeRequest) =>
      api<{ proposals: PlanProposal[] }>("/api/daily-plan/ai-propose-range", {
        method: "POST",
        body: input,
      }),
  });
}
