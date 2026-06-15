"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Sparkles,
  Target,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DayTimeline } from "@/components/planning/DayTimeline";
import { BlockEditDialog } from "@/components/planning/BlockEditDialog";
import { ReplanDialog } from "@/components/planning/ReplanDialog";
import { WorkModeSelector } from "@/components/planning/WorkModeSelector";
import { TemplateEditor } from "@/components/planning/TemplateEditor";
import { PlannerAiPatch } from "@/components/planning/PlannerAiPatch";
import { usePlanningDay, type PlanningBlock } from "@/hooks/usePlanningDay";
import {
  useCreateTimeBlock,
  type TimeBlockItem,
  type WorkMode,
} from "@/hooks/useTimeBlocks";
import { autoWorkMode } from "@/lib/planning/timeBlocks";
import { formatDateWithWeekday } from "@/lib/utils";

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, "0");
  const day = d.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Convert a merged block (template-derived OR persistent row) into the
 * shape `BlockEditDialog` expects when the user wants to edit it. For
 * template-derived blocks we pass `block=null` + a `defaultStartMin`
 * which makes the dialog open in CREATE mode pre-filled with the slot's
 * times — saving then writes a per-date override that eclipses the
 * template slot via the merge layer.
 */
function asEditableTimeBlock(b: PlanningBlock, date: string): TimeBlockItem {
  return {
    id: b.id,
    date,
    startMin: b.startMin,
    endMin: b.endMin,
    title: b.title,
    kind: b.kind,
    color: b.color,
    notes: b.notes,
    flex: b.flex,
    locked: b.locked,
    completed: b.completed,
    source: b.source,
    projectId: b.projectId,
    taskId: b.taskId,
    habitId: b.habitId,
    templateSlotId: b.templateSlotId,
    project: null,
    task: null,
    habit: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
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

  const { data, isLoading } = usePlanningDay(date);
  const createBlock = useCreateTimeBlock();

  // Keep the visible WorkMode in sync with whatever the API resolved (it
  // honours the user's stored default + weekday). Once data lands, prefer
  // the server value over our optimistic auto-derivation.
  useEffect(() => {
    if (data?.workMode) setMode(data.workMode);
  }, [data?.workMode]);

  function shift(days: number) {
    const d = new Date(dateObj);
    d.setDate(d.getDate() + days);
    setDate(toISODate(d));
    setMode(autoWorkMode(d, "WFH"));
  }

  function handleBlockClick(b: PlanningBlock) {
    // Template-derived blocks → open as CREATE seeded from the slot, so
    // editing the time/title writes a per-date override.
    if (!b.persistent) {
      setEditing(null);
      setDefaultStart(b.startMin);
      setEditOpen(true);
      return;
    }
    setEditing(asEditableTimeBlock(b, date));
    setDefaultStart(undefined);
    setEditOpen(true);
  }

  function handleQuickAdd(startMin: number) {
    setEditing(null);
    setDefaultStart(startMin);
    setEditOpen(true);
  }

  // Convenience action: materialise every template slot for this day into
  // real rows, so the user can then tweak them individually without losing
  // them across reloads. Disabled once every block is already persistent
  // (avoids silent duplication).
  async function handleMaterialise() {
    if (!data) return;
    const slotsToCreate = data.blocks.filter((b) => !b.persistent);
    if (slotsToCreate.length === 0) {
      toast.info("Nothing to materialise — every block is already saved.");
      return;
    }
    try {
      for (const b of slotsToCreate) {
        await createBlock.mutateAsync({
          date,
          startMin: b.startMin,
          endMin: b.endMin,
          title: b.title,
          kind: b.kind,
          notes: b.notes ?? null,
          flex: b.flex,
          locked: false,
          completed: false,
          source: "TEMPLATE",
          templateSlotId: b.templateSlotId ?? null,
          projectId: b.projectId ?? null,
          habitId: b.habitId ?? null,
        });
      }
      toast.success(`Saved ${slotsToCreate.length} blocks for today`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // "Monday, 15-06-2026" — weekday + DD-MM-YYYY in IST.
  const dateLabel = formatDateWithWeekday(dateObj);

  const blocks = data?.blocks ?? [];
  const topPriorities = data?.topPriorities ?? [];
  const everyBlockPersistent = blocks.length > 0 && blocks.every((b) => b.persistent);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Planning"
        subtitle="One template, every day. Tweak with a sentence — saved instantly."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleMaterialise}
              disabled={createBlock.isPending || everyBlockPersistent}
              title="Save every template slot as an editable block for this date"
            >
              Pin all to today
            </Button>
            <Button onClick={() => setReplanOpen(true)} disabled={!blocks.length}>
              <Sparkles className="mr-1.5 h-4 w-4" /> Re-plan around a meeting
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
          <Button variant="ghost" size="sm" onClick={() => setShowTemplate((v) => !v)}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            {showTemplate ? "Hide" : "Edit"} {mode} template
          </Button>
        </div>
      </Card>

      {showTemplate && (
        <>
          <Card className="border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
            Edits here apply to <strong>every</strong> {mode} day going forward — your existing per-date
            tweaks (the blocks you&apos;ve saved or that Ollama added) stay untouched.
          </Card>
          <TemplateEditor workMode={mode} />
        </>
      )}

      <PlannerAiPatch date={date} />

      {topPriorities.length > 0 && (
        <Card className="space-y-1.5 p-3">
          <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
            <Target className="h-3 w-3" /> Top priorities for {dateLabel}
          </div>
          <ol className="ml-4 list-decimal space-y-0.5 text-sm">
            {topPriorities.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        </Card>
      )}

      <Card className="p-4">
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-[520px] w-full" />
          </div>
        ) : blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <CalendarDays className="h-10 w-10 text-muted-foreground" />
            <div>
              <p className="font-medium">No template for {mode} yet</p>
              <p className="text-xs text-muted-foreground">
                Edit the template above to design your typical {mode} day — it&apos;ll show up here automatically.
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setShowTemplate(true)}>
                Edit {mode} template
              </Button>
              <Button size="sm" onClick={() => handleQuickAdd(9 * 60)}>
                Add a one-off block
              </Button>
            </div>
          </div>
        ) : (
          <DayTimeline
            blocks={blocks}
            onBlockClick={handleBlockClick}
            onEmptyClick={(start) => handleQuickAdd(start)}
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
