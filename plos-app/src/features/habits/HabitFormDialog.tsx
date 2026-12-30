"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ClashNotices, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import {
  WEEKDAY_SHORT,
  WORK_MODES,
  WORK_MODE_LABELS,
  type RitualType,
  type WorkMode,
} from "@/lib/habits";
import { apiFetch } from "@/lib/query";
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

const RITUAL_WORDS: Record<RitualType | "", string> = {
  "": "Not a ritual",
  MORNING: "Morning ritual",
  EVENING: "Evening ritual",
};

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
  defaultPillarId = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  habit?: Habit | null;
  /** The pillar a new habit starts in, e.g. when added from a pillar page. */
  defaultPillarId?: string;
}) {
  const refresh = useRefreshHabits();
  const pillars = usePillarOptions();
  const edit = useEditForm(open, habit, (h) =>
    h ? formFrom(h) : { ...formFrom(), pillarId: defaultPillarId },
  );
  const { form, patch, dirty } = edit;
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) =>
        habit
          ? edit.save({
              url: `/api/habits/${habit.id}`,
              toBody: bodyFrom,
              load: () => loadFromList<Habit>("/api/habits?includeArchived=true", habit.id),
              limit,
            })
          : apiFetch("/api/habits", {
              method: "POST",
              body: bodyFrom(form),
              idempotencyKey: keyFor(bodyFrom(form)),
              signal: limit,
            }),
      { name, message: habit ? "Saved" : `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={habit ? "Edit habit" : "New habit"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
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
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices
          edit={edit}
          describe={wordsFor<HabitForm>({
            title: "Title",
            description: "Description",
            pillarId: ["Pillar", (id) => (id ? pillars.data?.find((p) => p.id === id)?.name : "")],
            ritualType: ["Ritual", (type) => RITUAL_WORDS[type]],
            workModes: [
              "Work modes",
              (modes) => modes.map((m) => WORK_MODE_LABELS[m]).join(", ") || "Every day",
            ],
            daysOfWeek: [
              "Days of the week",
              (days) => days.map((d) => WEEKDAY_SHORT[d - 1]).join(", ") || "Every day",
            ],
            time: "Time of day",
          })}
        />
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
                {(["", "MORNING", "EVENING"] as const).map((type) => (
                  <option key={type} value={type}>
                    {RITUAL_WORDS[type]}
                  </option>
                ))}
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
