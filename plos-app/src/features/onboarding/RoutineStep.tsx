"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { fromTimeInput, toTimeInput } from "@/features/planning/timeline";
import { ApiError } from "@/lib/query";
import type { RoutineInput, RoutineSuggestion } from "@/lib/validations/onboarding";
import { useMe, useSaveRoutine } from "./use-onboarding";

type Times = Record<
  | "wake"
  | "workStart"
  | "workEnd"
  | "weekdayStart"
  | "weekdayEnd"
  | "weekendStart"
  | "weekendEnd"
  | "quietStart"
  | "quietEnd",
  string
>;

const DEFAULTS = { wakeMin: 390, workStartMin: 570, workEndMin: 1080 };

function initialTimes(s: RoutineSuggestion | null, quiet: { start: number; end: number }): Times {
  const t = (m: number | undefined) => (m === undefined ? "" : toTimeInput(m));
  return {
    wake: t(s?.wakeMin ?? DEFAULTS.wakeMin),
    workStart: t(s?.workStartMin ?? DEFAULTS.workStartMin),
    workEnd: t(s?.workEndMin ?? DEFAULTS.workEndMin),
    weekdayStart: t(s?.sideProjectWeekday?.startMin),
    weekdayEnd: t(s?.sideProjectWeekday?.endMin),
    weekendStart: t(s?.sideProjectWeekend?.startMin),
    weekendEnd: t(s?.sideProjectWeekend?.endMin),
    quietStart: t(s?.quietStartMin ?? quiet.start),
    quietEnd: t(s?.quietEndMin ?? quiet.end),
  };
}

/** Both times or neither; `undefined` when only one is set. */
function slot(start: string, end: string): RoutineInput["sideProjectWeekday"] | undefined {
  if (!start && !end) return null;
  const startMin = fromTimeInput(start);
  const endMin = fromTimeInput(end, true);
  return startMin === null || endMin === null ? undefined : { startMin, endMin };
}

function toInput(t: Times): { input?: RoutineInput; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const required = (key: keyof Times, asEnd = false) => {
    const value = fromTimeInput(t[key], asEnd);
    if (value === null) fields[key] = "Enter a time.";
    return value ?? 0;
  };
  const input = {
    wakeMin: required("wake"),
    workStartMin: required("workStart"),
    workEndMin: required("workEnd", true),
    quietStartMin: required("quietStart"),
    quietEndMin: required("quietEnd"),
    sideProjectWeekday: slot(t.weekdayStart, t.weekdayEnd),
    sideProjectWeekend: slot(t.weekendStart, t.weekendEnd),
  };
  if (input.sideProjectWeekday === undefined) fields.weekdayEnd = "Enter both times, or neither.";
  if (input.sideProjectWeekend === undefined) fields.weekendEnd = "Enter both times, or neither.";
  return Object.keys(fields).length > 0 ? { fields } : { input: input as RoutineInput, fields };
}

/** Server field names → this form's fields. */
const FIELD_OF: Record<string, keyof Times> = {
  wakeMin: "wake",
  workStartMin: "workStart",
  workEndMin: "workEnd",
  sideProjectWeekday: "weekdayEnd",
  sideProjectWeekend: "weekendEnd",
  quietStartMin: "quietStart",
  quietEndMin: "quietEnd",
};

/**
 * Step 4: wake-up, work and side-project hours and quiet hours (PRD FR-ONB-01
 * (4)). Saving sets the weekday day templates and quiet hours; times read
 * from the profile arrive pre-filled, and only the owner saves them.
 */
export function RoutineStep({
  suggestion,
  onDone,
}: {
  suggestion: RoutineSuggestion | null;
  onDone: () => void;
}) {
  const me = useMe();
  const save = useSaveRoutine();
  const [times, setTimes] = React.useState<Times | null>(null);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const user = me.data?.user;
  const current =
    times ??
    (user ? initialTimes(suggestion, { start: user.quietStartMin, end: user.quietEndMin }) : null);

  async function submit() {
    if (!current) return;
    setError(null);
    const { input, fields: problems } = toInput(current);
    setFields(problems);
    if (!input) return;
    try {
      await save.mutateAsync(input);
      setSaved(true);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        const mapped: Record<string, string> = {};
        for (const [key, text] of Object.entries(err.fields)) {
          mapped[FIELD_OF[key.split(".")[0]!] ?? "workEnd"] = text;
        }
        setFields(mapped);
      }
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  if (saved) {
    return (
      <Notice tone="success">
        Routine saved. New weekday plans start from it. Fine-tune it any time in{" "}
        <Link href="/settings/routine" className="font-semibold underline">
          Settings → Profile &amp; routine
        </Link>
        .
      </Notice>
    );
  }
  if (me.isError)
    return <Notice tone="danger">Couldn&apos;t load your settings. Try again.</Notice>;
  if (!current) {
    return <SkeletonRegion label="Loading your settings" lines={3} />;
  }

  const time = (key: keyof Times, label: string, hint?: string) => (
    <Field label={label} error={fields[key]} {...(hint ? { hint } : {})}>
      {(control) => (
        <Input
          {...control}
          type="time"
          step={300}
          value={current[key]}
          onChange={(e) => setTimes({ ...current, [key]: e.target.value })}
        />
      )}
    </Field>
  );

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        Your usual weekday. PLOS builds your work-from-home and office day templates from it.
        {suggestion ? " Times from your profile are filled in; check them before saving." : ""}
      </p>
      <div className="grid gap-3 tablet:grid-cols-3">
        {time("wake", "Wake up")}
        {time("workStart", "Work starts")}
        {time("workEnd", "Work ends")}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-small font-semibold text-ink">Side project (optional)</legend>
        <div className="grid gap-3 tablet:grid-cols-4">
          {time("weekdayStart", "Weekdays from")}
          {time("weekdayEnd", "Weekdays to")}
          {time("weekendStart", "Weekends from")}
          {time("weekendEnd", "Weekends to")}
        </div>
      </fieldset>
      <div className="grid gap-3 tablet:grid-cols-2">
        {time("quietStart", "Quiet hours from", "No notifications from this time.")}
        {time("quietEnd", "Quiet hours to")}
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button onClick={() => void submit()} loading={save.isPending}>
        Save routine
      </Button>
    </div>
  );
}
