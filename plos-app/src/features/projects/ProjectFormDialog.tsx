"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { patchChanged } from "@/components/ui/changed-fields";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { useFormOnOpen } from "@/features/tasks/TaskForm";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import {
  PROJECT_STAGES,
  PROJECT_TYPES,
  STAGE_LABELS,
  TYPE_LABELS,
  type ProjectStage,
  type ProjectType,
} from "@/lib/projects";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { useRefreshProjects, type Project } from "./use-projects";

interface ProjectForm {
  title: string;
  emoji: string;
  type: ProjectType;
  stage: ProjectStage;
  pillarId: string;
  description: string;
  milestones: string;
  notes: string;
}

function formFrom(p?: Project | null): ProjectForm {
  return {
    title: p?.title ?? "",
    emoji: p?.emoji ?? "",
    type: p?.type ?? "PERSONAL",
    stage: p?.stage ?? "IDEA",
    pillarId: p?.pillarId ?? "",
    description: p?.description ?? "",
    milestones: (p?.milestones ?? []).join("\n"),
    notes: p?.notes ?? "",
  };
}

function bodyFrom(form: ProjectForm) {
  return {
    title: form.title,
    emoji: form.emoji,
    type: form.type,
    stage: form.stage,
    pillarId: form.pillarId || null,
    description: form.description,
    notes: form.notes,
    milestones: form.milestones
      .split("\n")
      .map((m) => m.trim())
      .filter(Boolean),
  };
}

/** Create or edit a project (API §7.6). Milestones are one per line. */
export function ProjectFormDialog({
  open,
  onOpenChange,
  project,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project?: Project | null;
}) {
  const refresh = useRefreshProjects();
  const pillars = usePillarOptions();
  const [form, patch, dirty, seed] = useFormOnOpen(open, () => formFrom(project));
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
      if (project) {
        await patchChanged(`/api/projects/${project.id}`, body, bodyFrom(seed));
      } else {
        await apiFetch("/api/projects", { method: "POST", body, idempotencyKey: key });
      }
      await refresh();
      notify(project ? "Saved" : `Added '${form.title.trim()}'`);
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
      title={project ? "Edit project" : "New project"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            {project ? "Save" : "Add project"}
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
        <div className="grid grid-cols-[1fr_5rem] gap-4">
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
          <Field label="Emoji" optional error={fields.emoji}>
            {(p) => (
              <Input
                {...p}
                value={form.emoji}
                maxLength={16}
                onChange={(e) => patch({ emoji: e.target.value })}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-4 tablet:grid-cols-3">
          <Field label="Stage" error={fields.stage}>
            {(p) => (
              <Select
                {...p}
                value={form.stage}
                onChange={(e) => patch({ stage: e.target.value as ProjectStage })}
              >
                {PROJECT_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Type" error={fields.type}>
            {(p) => (
              <Select
                {...p}
                value={form.type}
                onChange={(e) => patch({ type: e.target.value as ProjectType })}
              >
                {PROJECT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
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
        <Field
          label="Milestones"
          optional
          hint="One per line."
          error={Object.entries(fields).find(([k]) => k.startsWith("milestones"))?.[1]}
        >
          {(p) => (
            <Textarea
              {...p}
              value={form.milestones}
              onChange={(e) => patch({ milestones: e.target.value })}
            />
          )}
        </Field>
        <Field label="Notes" optional error={fields.notes}>
          {(p) => (
            <Textarea
              {...p}
              value={form.notes}
              maxLength={10_000}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
