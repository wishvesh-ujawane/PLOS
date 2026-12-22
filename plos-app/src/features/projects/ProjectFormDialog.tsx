"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ClashNotices, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import {
  PROJECT_STAGES,
  PROJECT_TYPES,
  STAGE_LABELS,
  TYPE_LABELS,
  type ProjectStage,
  type ProjectType,
} from "@/lib/projects";
import { apiFetch } from "@/lib/query";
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
  const edit = useEditForm(open, project, formFrom);
  const { form, patch, dirty } = edit;
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) => {
        if (!project) {
          const body = bodyFrom(form);
          return apiFetch("/api/projects", {
            method: "POST",
            body,
            idempotencyKey: keyFor(body),
            signal: limit,
          });
        }
        const url = `/api/projects/${project.id}`;
        const load = () => apiFetch<Project>(url);
        return edit.save({ url, toBody: bodyFrom, load, limit });
      },
      { name, message: project ? "Saved" : `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={project ? "Edit project" : "New project"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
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
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices
          edit={edit}
          describe={wordsFor<ProjectForm>({
            title: "Title",
            emoji: "Emoji",
            type: ["Type", (type) => TYPE_LABELS[type]],
            stage: ["Stage", (stage) => STAGE_LABELS[stage]],
            pillarId: ["Pillar", (id) => (id ? pillars.data?.find((p) => p.id === id)?.name : "")],
            description: "Description",
            milestones: "Milestones",
            notes: "Notes",
          })}
        />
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
