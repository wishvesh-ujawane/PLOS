"use client";

import * as React from "react";
import { Field, Switch } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { todayIst } from "@/lib/dates";
import { PRIORITIES, REPEAT_RULES, type Priority, type RepeatRule } from "@/lib/tasks";
import { usePillarOptions, useProjectOptions, type Task } from "./use-tasks";

export interface TaskFormValues {
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string;
  today: boolean;
  estimateMin: string;
  repeatRule: RepeatRule;
  pillarId: string;
  projectId: string;
}

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  NONE: "Doesn't repeat",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
  YEARLY: "Every year",
};

export function formFromTask(
  task?: Task | null,
  defaults: Partial<TaskFormValues> = {},
): TaskFormValues {
  return {
    title: task?.title ?? "",
    notes: task?.notes ?? "",
    priority: task?.priority ?? "P3",
    dueDate: task?.dueDate ?? "",
    today: task ? task.plannedFor === todayIst() : false,
    estimateMin: task?.estimateMin ? String(task.estimateMin) : "",
    repeatRule: task?.repeatRule ?? "NONE",
    pillarId: task?.pillarId ?? "",
    projectId: task?.projectId ?? "",
    ...defaults,
  };
}

/** Request body for POST/PATCH /api/tasks (API §7.5). */
export function bodyFromForm(form: TaskFormValues, task?: Task | null) {
  const estimate = form.estimateMin.trim();
  const today = todayIst();
  const plannedFor = form.today
    ? today
    : task?.plannedFor && task.plannedFor !== today
      ? task.plannedFor
      : null;
  return {
    title: form.title,
    notes: form.notes,
    priority: form.priority,
    dueDate: form.dueDate || null,
    plannedFor,
    estimateMin: estimate ? Number(estimate) : null,
    repeatRule: form.repeatRule,
    pillarId: form.pillarId || null,
    projectId: form.projectId || null,
  };
}

/** The task fields (DESIGN §8.7 forms). Field errors come from the API's `fields`. */
export function TaskFormFields({
  form,
  onChange,
  fields,
}: {
  form: TaskFormValues;
  onChange: (patch: Partial<TaskFormValues>) => void;
  fields: Record<string, string>;
}) {
  const pillars = usePillarOptions();
  const projects = useProjectOptions();
  return (
    <div className="space-y-4">
      {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
      <Field label="Title" error={fields.title}>
        {(p) => (
          <Input
            {...p}
            value={form.title}
            maxLength={200}
            onChange={(e) => onChange({ title: e.target.value })}
          />
        )}
      </Field>
      <Switch
        label="Add to Today"
        description="Shows the task in Today, without changing its due date."
        checked={form.today}
        onChange={(today) => onChange({ today })}
      />
      <div className="grid gap-4 tablet:grid-cols-2">
        <Field label="Due date" optional error={fields.dueDate}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.dueDate}
              onChange={(e) => onChange({ dueDate: e.target.value })}
            />
          )}
        </Field>
        <Field label="Priority" error={fields.priority}>
          {(p) => (
            <Select
              {...p}
              value={form.priority}
              onChange={(e) => onChange({ priority: e.target.value as Priority })}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Repeat" error={fields.repeatRule}>
          {(p) => (
            <Select
              {...p}
              value={form.repeatRule}
              onChange={(e) => onChange({ repeatRule: e.target.value as RepeatRule })}
            >
              {REPEAT_RULES.map((value) => (
                <option key={value} value={value}>
                  {REPEAT_LABELS[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Estimate (minutes)" optional error={fields.estimateMin}>
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              value={form.estimateMin}
              onChange={(e) => onChange({ estimateMin: e.target.value })}
            />
          )}
        </Field>
        <Field label="Pillar" optional error={fields.pillarId}>
          {(p) => (
            <Select
              {...p}
              value={form.pillarId}
              onChange={(e) => onChange({ pillarId: e.target.value })}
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
        <Field label="Project" optional error={fields.projectId}>
          {(p) => (
            <Select
              {...p}
              value={form.projectId}
              onChange={(e) => onChange({ projectId: e.target.value })}
            >
              <option value="">No project</option>
              {(projects.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Notes" optional error={fields.notes}>
        {(p) => (
          <Textarea
            {...p}
            value={form.notes}
            maxLength={10_000}
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        )}
      </Field>
    </div>
  );
}

/** Keeps a form in sync with `open`, resetting it each time the dialog opens (no effect). */
export function useFormOnOpen<T>(open: boolean, initial: () => T) {
  const [form, setForm] = React.useState(initial);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setForm(initial());
  }
  const patch = (p: Partial<T>) => setForm((f) => ({ ...f, ...p }));
  return [form, patch] as const;
}
