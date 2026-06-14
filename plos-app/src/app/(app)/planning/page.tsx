"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw, Sparkles, Settings2, Bot, CalendarRange } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DayTimeline } from "@/components/planning/DayTimeline";
import { BlockEditDialog } from "@/components/planning/BlockEditDialog";
import { ReplanDialog } from "@/components/planning/ReplanDialog";
import { WorkModeSelector } from "@/components/planning/WorkModeSelector";
import { TemplateEditor } from "@/components/planning/TemplateEditor";
import { AIPlanReviewPanel } from "@/components/planning/AIPlanReviewPanel";
import { WeekPlanReviewPanel } from "@/components/planning/WeekPlanReviewPanel";
import {
  useTimeBlocks,
  useGenerateDay,
  useProposeAiPlan,
  useProposeAiPlanRange,
  useAcceptAiPlan,
  type TimeBlockItem,
  type WorkMode,
  type PlanProposal,
  type PlanProposalBlock,
} from "@/hooks/useTimeBlocks";
import { autoWorkMode } from "@/lib/planning/timeBlocks";

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, "0");
  const day = d.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function PlanningPage() {
  const [date, setDate] = useState(() => toISODate(new Date()));
  const dateObj = useMemo(() => new Date(date + "T00:00:00"), [date]);
  const auto: WorkMode = useMemo(() => autoWorkMode(dateObj, "WFH"), [dateObj]);
  const [mode, setMode] = useState<WorkMode>(auto);
  const [editing, setEditing] = useState<TimeBlockItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [defaultStart, setDefaultStart] = useState<number | undefined>();
  const [replanOpen, setReplanOpen] = useState(false);
  const [showTemplate, setShowTemplate] = useState(false);

  const { data: blocks, isLoading } = useTimeBlocks(date);
  const generate = useGenerateDay();
  const proposeAi = useProposeAiPlan();
  const proposeAiRange = useProposeAiPlanRange();
  const acceptAi = useAcceptAiPlan();
  const [aiProposal, setAiProposal] = useState<PlanProposal | null>(null);
  const [weekProposals, setWeekProposals] = useState<PlanProposal[] | null>(null);

  function shift(days: number) {
    const d = new Date(dateObj);
    d.setDate(d.getDate() + days);
    setDate(toISODate(d));
    setMode(autoWorkMode(d, "WFH"));
    setAiProposal(null); // navigating away invalidates an in-flight proposal
    setWeekProposals(null);
  }

  async function handleApplyTemplate(replace = false) {
    try {
      const res = await generate.mutateAsync({ date, workMode: mode, replace });
      toast.success(`Added ${res.created} blocks`);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("already planned")) {
        if (confirm("Day already has blocks. Regenerate from template? (Manual blocks are kept.)")) {
          await handleApplyTemplate(true);
        }
      } else {
        toast.error(msg);
      }
    }
  }

  async function handleAiPlan() {
    setAiProposal(null);
    setWeekProposals(null);
    try {
      const res = await proposeAi.mutateAsync({ date, workMode: mode });
      setAiProposal(res.proposal);
      if (res.proposal.blocks.length === 0) {
        toast.warning("AI couldn't fit any new blocks around your existing schedule.");
      } else {
        toast.success(`AI proposed ${res.proposal.blocks.length} blocks — review below.`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleAcceptProposal(picked: PlanProposalBlock[]) {
    if (!aiProposal) return;
    try {
      const res = await acceptAi.mutateAsync({
        date: aiProposal.date,
        workMode: aiProposal.workMode,
        blocks: picked,
        clearOverlappingAi: true,
      });
      toast.success(
        `Saved ${res.created} AI block${res.created === 1 ? "" : "s"}` +
          (res.deleted > 0 ? ` (replaced ${res.deleted})` : ""),
      );
      setAiProposal(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handlePlanWeek() {
    setWeekProposals(null);
    setAiProposal(null);
    // Plan the next 7 days starting from the current page date (inclusive).
    const startDate = date;
    const endObj = new Date(dateObj);
    endObj.setDate(endObj.getDate() + 6);
    const endDate = toISODate(endObj);
    try {
      const res = await proposeAiRange.mutateAsync({ startDate, endDate });
      setWeekProposals(res.proposals);
      const nonEmpty = res.proposals.filter((p) => p.blocks.length > 0).length;
      if (nonEmpty === 0) {
        toast.warning("AI couldn't fit blocks into any day this week.");
      } else {
        toast.success(`AI proposed plans for ${nonEmpty} of ${res.proposals.length} days — review below.`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleAcceptDay(
    dayDate: string,
    workMode: WorkMode,
    picked: PlanProposalBlock[],
  ) {
    try {
      const res = await acceptAi.mutateAsync({
        date: dayDate,
        workMode,
        blocks: picked,
        clearOverlappingAi: true,
      });
      toast.success(
        `${dayDate}: saved ${res.created} block${res.created === 1 ? "" : "s"}` +
          (res.deleted > 0 ? ` (replaced ${res.deleted})` : ""),
      );
    } catch (e) {
      toast.error(`${dayDate}: ${(e as Error).message}`);
    }
  }

  const dateLabel = dateObj.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Planning"
        subtitle="Time-blocked, mode-aware, re-planable."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={handleAiPlan}
              disabled={proposeAi.isPending || !!aiProposal || proposeAiRange.isPending || !!weekProposals}
            >
              <Bot className="mr-1.5 h-4 w-4" />
              {proposeAi.isPending ? "Thinking…" : "AI plan my day"}
            </Button>
            <Button
              variant="outline"
              onClick={handlePlanWeek}
              disabled={proposeAiRange.isPending || !!weekProposals || proposeAi.isPending || !!aiProposal}
            >
              <CalendarRange className="mr-1.5 h-4 w-4" />
              {proposeAiRange.isPending ? "Planning the week…" : "AI plan this week"}
            </Button>
            <Button onClick={() => setReplanOpen(true)} disabled={!blocks?.length}>
              <Sparkles className="mr-1.5 h-4 w-4" /> Re-plan day
            </Button>
          </div>
        }
      />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => shift(-1)} aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="px-2 text-sm font-medium">{dateLabel}</div>
          <Button variant="ghost" size="icon" onClick={() => shift(1)} aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const t = new Date();
              setDate(toISODate(t));
              setMode(autoWorkMode(t, "WFH"));
            }}
          >
            Today
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WorkModeSelector value={mode} auto={auto} onChange={setMode} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleApplyTemplate(false)}
            disabled={generate.isPending}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {generate.isPending ? "Applying…" : "Apply template"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowTemplate((v) => !v)}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            {showTemplate ? "Hide" : "Edit"} template
          </Button>
        </div>
      </Card>

      {showTemplate && <TemplateEditor workMode={mode} />}

      {aiProposal && (
        <AIPlanReviewPanel
          proposal={aiProposal}
          pending={acceptAi.isPending}
          onAccept={handleAcceptProposal}
          onDiscard={() => setAiProposal(null)}
        />
      )}

      {weekProposals && (
        <WeekPlanReviewPanel
          proposals={weekProposals}
          pending={acceptAi.isPending}
          onAcceptDay={handleAcceptDay}
          onDiscard={() => setWeekProposals(null)}
        />
      )}

      <Card className="p-4">
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-[520px] w-full" />
          </div>
        ) : !blocks || blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <CalendarDays className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="font-medium">No blocks for this day yet</p>
              <p className="text-xs text-muted-foreground">
                Apply the {mode} template, or click anywhere on the timeline to add one.
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => handleApplyTemplate(false)} disabled={generate.isPending}>
                Apply {mode} template
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setDefaultStart(9 * 60);
                  setEditOpen(true);
                }}
              >
                Add a block
              </Button>
            </div>
          </div>
        ) : (
          <DayTimeline
            blocks={blocks}
            onBlockClick={(b) => {
              setEditing(b);
              setDefaultStart(undefined);
              setEditOpen(true);
            }}
            onEmptyClick={(start) => {
              setEditing(null);
              setDefaultStart(start);
              setEditOpen(true);
            }}
          />
        )}
      </Card>

      <BlockEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        date={date}
        block={editing}
        defaultStartMin={defaultStart}
      />
      <ReplanDialog open={replanOpen} onOpenChange={setReplanOpen} date={date} />
    </div>
  );
}
