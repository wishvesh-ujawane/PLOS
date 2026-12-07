"use client";

import { useEffect, useState } from "react";
import { Save, Sunrise, Moon, Briefcase } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useDailyPlan, useUpsertDailyPlan } from "@/hooks/useDailyPlan";
import type { EveningNote } from "@/lib/validations/dailyPlan";
import type { WorkMode } from "@/lib/validations/habit";

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const WORK_MODES: WorkMode[] = ["WFH", "WFO", "SATURDAY", "SUNDAY"];

export function DailyPlanPanel() {
  const date = todayISO();
  const { data: plan, isLoading } = useDailyPlan(date);
  const upsertMut = useUpsertDailyPlan();

  const [workMode, setWorkMode] = useState<WorkMode>("WFH");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [p3, setP3] = useState("");
  const [morningNote, setMorningNote] = useState("");
  const [evening, setEvening] = useState<EveningNote>({ wentWell: "", blockers: "", tomorrow: "" });

  useEffect(() => {
    if (plan) {
      setWorkMode(plan.workMode);
      setP1(plan.topPriorities[0] ?? "");
      setP2(plan.topPriorities[1] ?? "");
      setP3(plan.topPriorities[2] ?? "");
      setMorningNote(plan.morningNote ?? "");
      setEvening({
        wentWell: plan.eveningNote?.wentWell ?? "",
        blockers: plan.eveningNote?.blockers ?? "",
        tomorrow: plan.eveningNote?.tomorrow ?? "",
      });
    }
  }, [plan]);

  async function saveMorning() {
    const tp = [p1, p2, p3].map((s) => s.trim()).filter(Boolean);
    try {
      await upsertMut.mutateAsync({
        date,
        workMode,
        topPriorities: tp,
        morningNote: morningNote || null,
      });
      toast.success("Morning plan saved");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function saveEvening() {
    try {
      await upsertMut.mutateAsync({
        date,
        eveningNote: {
          wentWell: evening.wentWell ?? "",
          blockers: evening.blockers ?? "",
          tomorrow: evening.tomorrow ?? "",
        },
      });
      toast.success("Evening review saved");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  if (isLoading) {
    return (
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-lg border border-input bg-card/40 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Sunrise className="h-4 w-4 text-amber-400" /> Morning plan
          </h2>
          <Button size="sm" variant="outline" onClick={saveMorning} disabled={upsertMut.isPending}>
            <Save className="h-3.5 w-3.5" /> Save
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-muted-foreground">Work mode</span>
          <Select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value as WorkMode)}
            className="h-7 w-auto py-0 text-xs"
          >
            {WORK_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Top 3 priorities</p>
          <Input
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            placeholder="1. The most important thing"
          />
          <Input
            value={p2}
            onChange={(e) => setP2(e.target.value)}
            placeholder="2. The second thing"
          />
          <Input
            value={p3}
            onChange={(e) => setP3(e.target.value)}
            placeholder="3. The third thing"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Intentions</p>
          <Textarea
            value={morningNote}
            onChange={(e) => setMorningNote(e.target.value)}
            placeholder="How do I want to show up today?"
            className="min-h-[80px]"
          />
        </div>
      </section>

      <section className="rounded-lg border border-input bg-card/40 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Moon className="h-4 w-4 text-indigo-400" /> Evening review
          </h2>
          <Button size="sm" variant="outline" onClick={saveEvening} disabled={upsertMut.isPending}>
            <Save className="h-3.5 w-3.5" /> Save
          </Button>
        </div>

        <div className="space-y-2">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">What went well</p>
            <Textarea
              value={evening.wentWell ?? ""}
              onChange={(e) => setEvening((s) => ({ ...s, wentWell: e.target.value }))}
              placeholder="Wins, breakthroughs, gratitude…"
              className="min-h-[60px]"
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Blockers</p>
            <Textarea
              value={evening.blockers ?? ""}
              onChange={(e) => setEvening((s) => ({ ...s, blockers: e.target.value }))}
              placeholder="What got in the way?"
              className="min-h-[60px]"
            />
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">For tomorrow</p>
            <Textarea
              value={evening.tomorrow ?? ""}
              onChange={(e) => setEvening((s) => ({ ...s, tomorrow: e.target.value }))}
              placeholder="Carry-overs, next first move…"
              className="min-h-[60px]"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
