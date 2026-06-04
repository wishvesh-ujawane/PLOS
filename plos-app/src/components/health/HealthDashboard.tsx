"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useHealthSummary,
  useCreateHealthLog,
  type HealthType,
  type HealthSummary,
} from "@/hooks/useHealth";
import {
  Footprints,
  Moon,
  Droplets,
  Dumbbell,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type StatDef = {
  key: HealthType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  unit: string;
  goal?: number;
  format: (v: number) => string;
  color: string;
  bg: string;
};

const STATS: StatDef[] = [
  {
    key: "STEPS",
    label: "Steps",
    icon: Footprints,
    unit: "steps",
    goal: 10000,
    format: (v) => v.toLocaleString(),
    color: "text-plos-health",
    bg: "bg-plos-health",
  },
  {
    key: "SLEEP",
    label: "Sleep",
    icon: Moon,
    unit: "hr",
    goal: 8,
    format: (v) => `${v.toFixed(1)}h`,
    color: "text-plos-career",
    bg: "bg-plos-career",
  },
  {
    key: "WATER",
    label: "Water",
    icon: Droplets,
    unit: "L",
    goal: 2.5,
    format: (v) => `${v.toFixed(1)}L`,
    color: "text-plos-work",
    bg: "bg-plos-work",
  },
  {
    key: "WORKOUT",
    label: "Workout",
    icon: Dumbbell,
    unit: "min",
    goal: 30,
    format: (v) => `${v}m`,
    color: "text-plos-personal",
    bg: "bg-plos-personal",
  },
];

export function HealthDashboard() {
  const { data, isLoading, error } = useHealthSummary(7);
  const [dialog, setDialog] = React.useState<HealthType | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Health"
        subtitle={data ? `Last 7 days · ${data.totalLogs} entries` : "Track what moves the needle"}
        action={
          <Button onClick={() => setDialog("STEPS")}>
            <Plus className="h-4 w-4" />
            Log entry
          </Button>
        }
      />

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s) =>
          isLoading || !data ? (
            <Skeleton key={s.key} className="h-32 w-full" />
          ) : (
            <StatCard key={s.key} def={s} data={data} onAdd={() => setDialog(s.key)} />
          ),
        )}
      </div>

      {!isLoading && data && (
        <div className="grid gap-4 lg:grid-cols-2">
          {STATS.map((s) => (
            <WeeklyBarChart key={s.key} def={s} data={data} />
          ))}
        </div>
      )}

      {dialog && (
        <LogDialog
          defaultType={dialog}
          open={!!dialog}
          onOpenChange={(v) => setDialog(v ? dialog : null)}
        />
      )}
    </div>
  );
}

function StatCard({
  def,
  data,
  onAdd,
}: {
  def: StatDef;
  data: HealthSummary;
  onAdd: () => void;
}) {
  const today = data.today;
  const value =
    def.key === "STEPS"
      ? today.steps
      : def.key === "SLEEP"
      ? today.sleep
      : def.key === "WATER"
      ? today.water
      : today.workout;
  const pct = def.goal ? Math.min(100, Math.round((value / def.goal) * 100)) : 0;
  const Icon = def.icon;

  return (
    <Card className="group relative flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={cn("grid h-8 w-8 place-items-center rounded-md bg-accent", def.color)}>
            <Icon className="h-4 w-4" />
          </div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {def.label}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
          onClick={onAdd}
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div>
        <p className="text-2xl font-semibold">{def.format(value || 0)}</p>
        {def.goal ? (
          <p className="text-xs text-muted-foreground">of {def.format(def.goal)} goal</p>
        ) : null}
      </div>
      {def.goal ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-all", def.bg)}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </Card>
  );
}

function WeeklyBarChart({ def, data }: { def: StatDef; data: HealthSummary }) {
  const series = data.series[def.key];
  const values = data.days.map((d) => series[d] ?? 0);
  const max = Math.max(def.goal ?? 1, ...values, 1);

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", def.bg)} />
          <h3 className="text-sm font-medium">{def.label} · 7 days</h3>
        </div>
        {def.goal ? (
          <span className="text-[11px] text-muted-foreground">
            goal {def.format(def.goal)}
          </span>
        ) : null}
      </div>
      <div className="flex h-32 items-end gap-1.5">
        {data.days.map((d, i) => {
          const v = values[i];
          const h = Math.max(2, (v / max) * 100);
          const isToday = i === data.days.length - 1;
          return (
            <div key={d} className="flex flex-1 flex-col items-center gap-1">
              <div className="relative w-full flex-1 flex items-end">
                <div
                  className={cn(
                    "w-full rounded-t-sm transition-all",
                    v > 0 ? def.bg : "bg-muted/50",
                    isToday && "ring-2 ring-offset-2 ring-offset-card ring-foreground/20",
                  )}
                  style={{ height: `${h}%` }}
                  title={`${d}: ${def.format(v)}`}
                />
              </div>
              <span className="text-[10px] text-muted-foreground">
                {new Date(d).toLocaleDateString(undefined, { weekday: "short" })[0]}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function LogDialog({
  defaultType,
  open,
  onOpenChange,
}: {
  defaultType: HealthType;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [type, setType] = React.useState<HealthType>(defaultType);
  const [date, setDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [value, setValue] = React.useState("");
  const [note, setNote] = React.useState("");
  const create = useCreateHealthLog();

  React.useEffect(() => {
    if (open) {
      setType(defaultType);
      setValue("");
      setNote("");
      setDate(new Date().toISOString().slice(0, 10));
    }
  }, [open, defaultType]);

  const meta = STATS.find((s) => s.key === type);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(value);
    if (Number.isNaN(v)) return;
    try {
      await create.mutateAsync({
        type,
        date,
        value: v,
        unit: meta?.unit,
        note,
      });
      toast.success("Logged");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Log health entry">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="h-type">Type</Label>
            <Select
              id="h-type"
              value={type}
              onChange={(e) => setType(e.target.value as HealthType)}
            >
              <option value="STEPS">Steps</option>
              <option value="SLEEP">Sleep (hr)</option>
              <option value="WATER">Water (L)</option>
              <option value="WORKOUT">Workout (min)</option>
              <option value="WEIGHT">Weight (kg)</option>
              <option value="MOOD">Mood (1-5)</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="h-date">Date</Label>
            <Input
              id="h-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="h-val">Value {meta ? `(${meta.unit})` : ""}</Label>
          <Input
            id="h-val"
            type="number"
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            required
          />
        </div>
        <div>
          <Label htmlFor="h-note">Note</Label>
          <Input
            id="h-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending || !value}>
            {create.isPending ? "Saving…" : "Log"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
