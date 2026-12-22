"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { Field, Switch } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useBusinesses } from "@/features/businesses/use-businesses";
import { usePeople } from "@/features/relations/use-relations";
import { formatDay, todayIst } from "@/lib/dates";
import { PRIORITIES, REPEAT_RULES, type Priority, type RepeatRule } from "@/lib/tasks";
import { useGoalOptions, usePillarOptions, useProjectOptions, type Task } from "./use-tasks";

export interface TaskFormValues {
  title: string;
  notes: string;
  priority: Priority;
  dueDate: string;
  /** The planned day as saved, so a change of it elsewhere is noticed. "Add to Today" sets it. */
  plannedFor: string;
  estimateMin: string;
  repeatRule: RepeatRule;
  pillarId: string;
  projectId: string;
  goalId: string;
  businessId: string;
  personId: string;
}

export const REPEAT_LABELS: Record<RepeatRule, string> = {
  NONE: "Doesn't repeat",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
  YEARLY: "Every year",
};

/** What a new task starts with. */
export type TaskDefaults = Partial<TaskFormValues> & { today?: boolean };

export function formFromTask(
  task?: Task | null,
  { today = false, ...defaults }: TaskDefaults = {},
): TaskFormValues {
  return {
    title: task?.title ?? "",
    notes: task?.notes ?? "",
    priority: task?.priority ?? "P3",
    dueDate: task?.dueDate ?? "",
    plannedFor: task?.plannedFor ?? (today ? todayIst() : ""),
    estimateMin: task?.estimateMin ? String(task.estimateMin) : "",
    repeatRule: task?.repeatRule ?? "NONE",
    pillarId: task?.pillarId ?? "",
    projectId: task?.projectId ?? "",
    goalId: task?.goalId ?? "",
    businessId: task?.businessId ?? "",
    personId: task?.personId ?? "",
    ...defaults,
  };
}

const FIELD_LABELS: Record<keyof TaskFormValues, string> = {
  title: "Title",
  notes: "Notes",
  priority: "Priority",
  dueDate: "Due date",
  plannedFor: "Planned day",
  estimateMin: "Estimate",
  repeatRule: "Repeat",
  pillarId: "Pillar",
  projectId: "Project",
  goalId: "Goal",
  businessId: "Business",
  personId: "Person",
};

/** A field's label and its value in words, for the choice between two versions. */
export function describeField(form: TaskFormValues, key: keyof TaskFormValues) {
  const label = FIELD_LABELS[key];
  switch (key) {
    case "plannedFor":
    case "dueDate":
      return { label, other: form[key] && formatDay(form[key]) };
    case "estimateMin":
      return { label, other: form.estimateMin && `${form.estimateMin} min` };
    case "repeatRule":
      return { label, other: REPEAT_LABELS[form.repeatRule] };
    case "title":
    case "notes":
    case "priority":
      return { label, other: form[key] };
    // Links are ids here: only "cleared" can be said in words.
    case "pillarId":
    case "projectId":
    case "goalId":
    case "businessId":
    case "personId":
      return { label, other: form[key] ? undefined : "" };
    default: {
      const exhaustive: never = key;
      return exhaustive;
    }
  }
}

/** Request body for POST/PATCH /api/tasks (API §7.5). */
export function bodyFromForm(form: TaskFormValues) {
  const estimate = form.estimateMin.trim();
  return {
    title: form.title,
    notes: form.notes,
    priority: form.priority,
    dueDate: form.dueDate || null,
    plannedFor: form.plannedFor || null,
    estimateMin: estimate ? Number(estimate) : null,
    repeatRule: form.repeatRule,
    pillarId: form.pillarId || null,
    projectId: form.projectId || null,
    goalId: form.goalId || null,
    businessId: form.businessId || null,
    personId: form.personId || null,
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
  const today = todayIst();
  // Switching "Add to Today" off again gives back the day the task was planned for.
  const [otherDay, setOtherDay] = React.useState("");
  function addToToday(on: boolean) {
    if (on) setOtherDay(form.plannedFor);
    onChange({ plannedFor: on ? today : otherDay });
  }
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
        checked={form.plannedFor === today}
        onChange={addToToday}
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
      <TaskLinks form={form} onChange={onChange} fields={fields} />
    </div>
  );
}

/**
 * Optional links to a goal, business or person (FR-TSK-02), folded away under
 * "More" so adding a task stays quick. Open from the start when one is set.
 */
function TaskLinks({
  form,
  onChange,
  fields,
}: {
  form: TaskFormValues;
  onChange: (patch: Partial<TaskFormValues>) => void;
  fields: Record<string, string>;
}) {
  const linked = Boolean(form.goalId || form.businessId || form.personId);
  const invalid = Boolean(fields.goalId || fields.businessId || fields.personId);
  const [open, setOpen] = React.useState(linked);
  const shown = open || invalid;
  const goals = useGoalOptions(shown);
  const businesses = useBusinesses(false, shown);
  const people = usePeople(false, shown);
  return (
    <details
      open={shown}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group/more border-t border-line pt-2"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-body font-semibold text-ink tablet:min-h-10 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-4 text-ink-muted transition-transform duration-200 group-open/more:rotate-90"
        />
        More
        <span className="font-normal text-ink-muted">Goal, business, person</span>
      </summary>
      <div className="grid gap-4 pt-2 tablet:grid-cols-2">
        <LinkSelect
          label="Goal"
          none="No goal"
          value={form.goalId}
          options={(goals.data ?? [])
            .filter((g) => g.completedAt === null || g.id === form.goalId)
            .map((g) => ({ id: g.id, name: g.title }))}
          failed={goals.isError}
          error={fields.goalId}
          onChange={(goalId) => onChange({ goalId })}
        />
        <LinkSelect
          label="Business"
          none="No business"
          value={form.businessId}
          options={businesses.data?.items ?? []}
          failed={businesses.isError}
          error={fields.businessId}
          onChange={(businessId) => onChange({ businessId })}
        />
        <LinkSelect
          label="Person"
          none="No one"
          value={form.personId}
          options={people.data ?? []}
          failed={people.isError}
          error={fields.personId}
          onChange={(personId) => onChange({ personId })}
        />
      </div>
    </details>
  );
}

function LinkSelect({
  label,
  none,
  value,
  options,
  failed,
  error,
  onChange,
}: {
  label: string;
  none: string;
  value: string;
  options: ReadonlyArray<{ id: string; name: string }>;
  failed: boolean;
  error: string | undefined;
  onChange: (id: string) => void;
}) {
  // Archived items aren't in the list; the task's own link must still show as set.
  const missing = value !== "" && !options.some((o) => o.id === value);
  return (
    <Field
      label={label}
      optional
      error={error ?? (failed ? "Couldn't load the list. Close and open this again." : undefined)}
    >
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{none}</option>
          {missing ? <option value={value}>Current {label.toLowerCase()}</option> : null}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

/**
 * A dialog's form: starts from `initial()` each time it opens (no effect) and is left
 * alone while data refreshes behind it. The third value says whether it was edited,
 * the fourth is what it started from. A dialog that edits a saved item uses
 * `useEditForm` (components/ui/use-synced-form.ts), which also checks its version.
 */
export function useFormOnOpen<T>(open: boolean, initial: () => T) {
  const [form, setForm] = React.useState(initial);
  const [seed, setSeed] = React.useState(form);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const next = initial();
      setForm(next);
      setSeed(next);
    }
  }
  const patch = (p: Partial<T>) => setForm((f) => ({ ...f, ...p }));
  return [form, patch, JSON.stringify(form) !== JSON.stringify(seed), seed] as const;
}
