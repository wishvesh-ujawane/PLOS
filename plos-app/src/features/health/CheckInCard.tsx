"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { StaleNotice } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { changedFields, isEmpty } from "@/components/ui/changed-fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, MoodControl, NumberUnitInput } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SkeletonText } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { formatDay } from "@/lib/dates";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import { useCheckIn, type CheckIn } from "./use-health";

interface Form {
  sleepHours: string;
  steps: string;
  workoutMin: string;
  workoutType: string;
  weightKg: string;
  waterL: string;
  mood: number | null;
  energy: number | null;
}

const text = (v: number | null) => (v === null ? "" : String(v));

function formOf(c: CheckIn): Form {
  return {
    sleepHours: text(c.sleepHours),
    steps: text(c.steps),
    workoutMin: text(c.workoutMin),
    workoutType: c.workoutType ?? "",
    weightKg: text(c.weightKg),
    waterL: text(c.waterL),
    mood: c.mood,
    energy: c.energy,
  };
}

const num = (v: string) => (v.trim() === "" ? null : Number(v));

const bodyOf = (f: Form) => ({
  sleepHours: num(f.sleepHours),
  steps: num(f.steps),
  workoutMin: num(f.workoutMin),
  workoutType: f.workoutType,
  weightKg: num(f.weightKg),
  waterL: num(f.waterL),
  mood: f.mood,
  energy: f.energy,
});

function Summary({ c }: { c: CheckIn }) {
  const parts = [
    c.sleepHours !== null ? `Sleep ${c.sleepHours} hrs` : null,
    c.steps !== null ? `${c.steps.toLocaleString("en-IN")} steps` : null,
    c.workoutMin !== null
      ? `Workout ${c.workoutMin} min${c.workoutType ? ` (${c.workoutType})` : ""}`
      : null,
    c.weightKg !== null ? `Weight ${c.weightKg} kg` : null,
    c.waterL !== null ? `Water ${c.waterL} L` : null,
    c.mood !== null ? `Mood ${c.mood}/5` : null,
    c.energy !== null ? `Energy ${c.energy}/5` : null,
  ].filter(Boolean);
  return (
    <ul aria-label="Today's check-in" className="flex flex-wrap gap-2 text-small">
      {parts.map((p) => (
        <li key={p} className="rounded-full bg-surface-sunken px-2.5 py-1">
          {p}
        </li>
      ))}
    </ul>
  );
}

/**
 * Today's check-in (DESIGN §14.7, FR-HLT-01): a one-screen form, or a summary
 * with Edit once something is logged. Mood and energy are saved on the day's
 * entry in the same request. Numbers typed before midnight stay on their own day.
 */
export function CheckInCard({ date: today }: { date: string }) {
  const client = useQueryClient();
  // `start` is what the day held when the edit began; only the difference is saved.
  const [draft, setDraft] = React.useState<{ date: string; form: Form; start: Form } | null>(null);
  const date = draft?.date ?? today;
  const form = draft?.form ?? null;
  const query = useCheckIn(date);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const c = query.data;
  const setForm = (next: Form | null) =>
    setDraft((d) => (next && c ? { date, form: next, start: d?.start ?? formOf(c) } : null));
  const editing = form !== null || (c !== undefined && !c.logged);
  const current = form ?? (c ? formOf(c) : null);
  const set = (patch: Partial<Form>) => setForm({ ...(current as Form), ...patch });

  async function save() {
    if (!current) return;
    setSaving(true);
    setFields({});
    try {
      const body = changedFields(bodyOf(current), draft ? bodyOf(draft.start) : bodyOf(current));
      if (!isEmpty(body)) {
        await apiFetch(`/api/health/check-in/${date}`, { method: "PUT", body });
      }
      await refreshAfter(client, "health");
      setForm(null);
      notify("Check-in saved");
    } catch (err) {
      setFields(
        err instanceof ApiError
          ? (err.fields ?? { _root: err.message })
          : { _root: "Couldn't save. Check your connection and try again." },
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="check-in-heading">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="check-in-heading">
          Today&apos;s check-in
        </CardTitle>
        <p className="text-small text-ink-muted">{formatDay(date, { weekday: true })}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {c && query.isError ? <StaleNotice query={query} /> : null}
        {!c && query.isError ? (
          <Notice tone="danger">
            Couldn&apos;t load today&apos;s check-in. Refresh to try again.
          </Notice>
        ) : !c || !current ? (
          <SkeletonText lines={3} />
        ) : !editing ? (
          <div className="space-y-3">
            <Summary c={c} />
            <Button variant="secondary" size="sm" onClick={() => setForm(formOf(c))}>
              Edit
            </Button>
          </div>
        ) : (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
            <div className="grid gap-4 tablet:grid-cols-3">
              <Field label="Sleep" error={fields.sleepHours}>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="hrs"
                    min={0}
                    max={24}
                    step="0.25"
                    value={current.sleepHours}
                    onChange={(e) => set({ sleepHours: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Steps" error={fields.steps}>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="steps"
                    min={0}
                    step="1"
                    value={current.steps}
                    onChange={(e) => set({ steps: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Workout" error={fields.workoutMin}>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="min"
                    min={0}
                    step="1"
                    value={current.workoutMin}
                    onChange={(e) => set({ workoutMin: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Workout type" optional error={fields.workoutType}>
                {(p) => (
                  <Input
                    {...p}
                    placeholder="e.g. Run"
                    maxLength={40}
                    value={current.workoutType}
                    onChange={(e) => set({ workoutType: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Weight" optional error={fields.weightKg}>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="kg"
                    min={20}
                    max={300}
                    step="0.1"
                    value={current.weightKg}
                    onChange={(e) => set({ weightKg: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Water" optional error={fields.waterL}>
                {(p) => (
                  <NumberUnitInput
                    {...p}
                    unit="L"
                    min={0}
                    max={15}
                    step="0.1"
                    value={current.waterL}
                    onChange={(e) => set({ waterL: e.target.value })}
                  />
                )}
              </Field>
            </div>
            <MoodControl label="Mood" value={current.mood} onChange={(mood) => set({ mood })} />
            <MoodControl
              label="Energy"
              value={current.energy}
              onChange={(energy) => set({ energy })}
            />
            <div className="flex gap-2">
              <Button type="submit" loading={saving}>
                Save check-in
              </Button>
              {form !== null && c.logged ? (
                <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
