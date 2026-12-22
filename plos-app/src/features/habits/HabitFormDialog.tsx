"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { patchChanged } from "@/components/ui/changed-fields";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import {
  WEEKDAY_SHORT,
  WORK_MODES,
  WORK_MODE_LABELS,
  type RitualType,
  type WorkMode,
} from "@/lib/habits";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { useRefreshHabits, type Habit } from "./use-habits";

interface HabitForm {
  title: string;
  description: string;
  pillarId: string;
  ritualType: RitualType | "";
  workModes: WorkMode[];
  daysOfWeek: number[];
  /** "HH:MM" or "" for no time. */
  time: string;
}

const toClock = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function formFrom(h?: Habit | null): HabitForm {
  return {
    title: h?.title ?? "",
    description: h?.description ?? "",
    pillarId: h?.pillarId ?? "",
    ritualType: h?.ritualType ?? "",
    workModes: h?.workModes ?? [],
    daysOfWeek: h?.daysOfWeek ?? [],
    time: h?.timeMin != null ? toClock(h.timeMin) : "",
  };
}

function bodyFrom(form: HabitForm) {
  return {
    title: form.title,
    description: form.description,
    pillarId: form.pillarId || null,
    ritualType: form.ritualType || null,
    workModes: form.workModes,
    daysOfWeek: form.daysOfWeek,
    timeMin: form.time ? Number(form.time.slice(0, 2)) * 60 + Number(form.time.slice(3, 5)) : null,
  };
}

/** Create or edit a habit (API §7.6, FR-HAB-02). No days and no work modes = every day. */
export function HabitFormDialog({
  open,
  onOpenChange,
  habit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  habit?: Habit | null;
}) {
  const refresh = useRefreshHabits();
  const pillars = usePillarOptions();
  const [form, patch, dirty, seed] = useFormOnOpen(open, () => formFrom(habit));
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [key, setKey] = React.useState(newIdempotencyKey);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFields({});
      setKey(newIdempotencyKey());
    }
  }

  async function submit() {
    setSaving(true);
    setFields({});
    const body = bodyFrom(form);
    try {
      if (habit) await patchChanged(`/api/habits/${habit.id}`, body, bodyFrom(seed));
      else await apiFetch("/api/habits", { method: "POST", body, idempotencyKey: key });
      await refresh();
      notify(habit ? "Saved" : `Added '${form.title.trim()}'`);
      onOpenChange(false);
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
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={habit ? "Edit habit" : "New habit"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {habit ? "Save" : "Add habit"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <Field label="Title" error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={200}
              onChange={(e) => patch({ title: e.target.value })}
            />
          )}
        </Field>
        <Field label="Description" optional error={fields.description}>
          {(p) => (
            <Input
              {...p}
              value={form.description}
              maxLength={500}
              onChange={(e) => patch({ description: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Ritual" error={fields.ritualType}>
            {(p) => (
              <Select
                {...p}
                value={form.ritualType}
                onChange={(e) => patch({ ritualType: e.target.value as RitualType | "" })}
              >
                <option value="">Not a ritual</option>
                <option value="MORNING">Morning ritual</option>
                <option value="EVENING">Evening ritual</option>
              </Select>
            )}
          </Field>
          <Field label="Pillar" optional error={fields.pillarId}>
            {(p) => (
              <Select
                {...p}
                value={form.pillarId}
                onChange={(e) => patch({ pillarId: e.target.value })}
              >
                <option value="">No pillar</option>
                {(pillars.data ?? []).map((pillar) => (
                  <option key={pillar.id} value={pillar.id}>
                    {pillar.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-small font-semibold text-ink">Days of the week</legend>
          <p className="text-small text-ink-muted">Leave all unticked for every day.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {WEEKDAY_SHORT.map((label, i) => {
              const day = i + 1;
              return (
                <label key={label} className="inline-flex min-h-11 items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    checked={form.daysOfWeek.includes(day)}
                    onChange={(e) =>
                      patch({
                        daysOfWeek: e.target.checked
                          ? [...form.daysOfWeek, day].sort((a, b) => a - b)
                          : form.daysOfWeek.filter((d) => d !== day),
                      })
                    }
                  />
                  {label}
                </label>
              );
            })}
          </div>
          {fields.daysOfWeek ? <p className="text-small text-danger">{fields.daysOfWeek}</p> : null}
        </fieldset>
        <Field
          label="Time of day"
          optional
          hint="PLOS uses it to place the habit in your routine."
          error={fields.timeMin}
        >
          {(p) => (
            <Input
              {...p}
              type="time"
              value={form.time}
              onChange={(e) => patch({ time: e.target.value })}
              className="max-w-40"
            />
          )}
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-small font-semibold text-ink">Work modes</legend>
          <p className="text-small text-ink-muted">
            Leave all unticked for every day. Ticked = only on days with that work mode.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {WORK_MODES.map((mode) => (
              <label key={mode} className="inline-flex min-h-11 items-center gap-2 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={form.workModes.includes(mode)}
                  onChange={(e) =>
                    patch({
                      workModes: e.target.checked
                        ? [...form.workModes, mode]
                        : form.workModes.filter((m) => m !== mode),
                    })
                  }
                />
                {WORK_MODE_LABELS[mode]}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
