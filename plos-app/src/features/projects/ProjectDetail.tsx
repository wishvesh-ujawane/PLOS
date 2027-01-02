"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TaskRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { notify, notifyUndo } from "@/components/ui/toast";
import { RelatedPanel } from "@/features/links/RelatedPanel";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { STAGE_LABELS, TYPE_LABELS } from "@/lib/projects";
import { ApiError, apiFetch } from "@/lib/query";
import { ProjectFormDialog } from "./ProjectFormDialog";
import { useProject, useRefreshProjects, type ProjectDetail as Detail } from "./use-projects";

/** Project detail: stage, milestones, notes and open tasks (API §7.6). */
export function ProjectDetail({ id }: { id: string }) {
  const project = useProject(id);
  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1 text-small text-ink-muted hover:text-ink"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Projects
      </Link>
      <QueryRegion query={project} loadingLabel="Loading project">
        {(data) => <ProjectView project={data} />}
      </QueryRegion>
    </div>
  );
}

function ProjectView({ project }: { project: Detail }) {
  const router = useRouter();
  const refresh = useRefreshProjects();
  const pillars = usePillarOptions();
  const [editing, setEditing] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [doneIds, setDoneIds] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();
  const pillar = pillars.data?.find((p) => p.id === project.pillarId);

  async function complete(taskId: string) {
    setError(null);
    setDoneIds((cur) => new Set(cur).add(taskId));
    try {
      await apiFetch(`/api/tasks/${taskId}/complete`, { method: "POST" });
      notifyUndo("Done", () => {
        void apiFetch(`/api/tasks/${taskId}/uncomplete`, { method: "POST" }).then(refresh);
      });
      setTimeout(() => void refresh(), 2000);
    } catch (err) {
      setDoneIds((cur) => {
        const next = new Set(cur);
        next.delete(taskId);
        return next;
      });
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiFetch(`/api/projects/${project.id}`, { method: "DELETE" });
      notify(`Deleted '${project.title}'`);
      router.push("/projects");
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete. Try again.");
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="animate-rise text-page font-semibold desktop:text-hero">
            {project.emoji ? <span aria-hidden="true">{project.emoji} </span> : null}
            {project.title}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-body text-ink-muted">
            <StatusChip tone={project.stage === "FOCUS" ? "ok" : "neutral"}>
              {STAGE_LABELS[project.stage]}
            </StatusChip>
            <span>{TYPE_LABELS[project.type]}</span>
            {pillar ? <span>{pillar.name}</span> : null}
            <span>
              {project.taskCounts.done} done · {project.taskCounts.open} open
            </span>
          </p>
          {project.description ? <p className="mt-2 text-body">{project.description}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="destructive-ghost" onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <Card as="section" aria-labelledby="project-tasks">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle as="h2" id="project-tasks">
            Open tasks
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Add task
          </Button>
        </CardHeader>
        <CardContent>
          {project.tasks.length === 0 ? (
            <p className="text-body text-ink-muted">No open tasks.</p>
          ) : (
            <ul aria-label="Project tasks">
              {project.tasks.map((t) => {
                const due =
                  t.dueDate ?? (t.plannedFor && t.plannedFor >= today ? t.plannedFor : null);
                return (
                  <TaskRow
                    key={t.id}
                    title={t.title}
                    done={doneIds.has(t.id)}
                    onToggle={(on) => on && void complete(t.id)}
                    dueLabel={due ? formatRelativeDay(due, today) : undefined}
                    overdue={t.isOverdue}
                    priority={t.priority}
                    aiCreated={t.source === "AI" || t.source === "REVIEW"}
                  />
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="project-milestones">
        <CardHeader>
          <CardTitle as="h2" id="project-milestones">
            Milestones
          </CardTitle>
        </CardHeader>
        <CardContent>
          {project.milestones.length === 0 ? (
            <p className="text-body text-ink-muted">No milestones yet. Add them with Edit.</p>
          ) : (
            <ol aria-label="Milestones" className="list-decimal space-y-1 pl-5 text-body">
              {project.milestones.map((m, i) => (
                <li key={`${i}-${m}`}>{m}</li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {project.notes ? (
        <Card as="section" aria-labelledby="project-notes">
          <CardHeader>
            <CardTitle as="h2" id="project-notes">
              Notes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-body">{project.notes}</p>
          </CardContent>
        </Card>
      ) : null}

      <RelatedPanel type="project" id={project.id} heading="h2" hideDerived="task" />

      <ProjectFormDialog open={editing} onOpenChange={setEditing} project={project} />
      <NewTaskDialog
        open={adding}
        onOpenChange={(open) => {
          setAdding(open);
          if (!open) void refresh();
        }}
        defaults={{ projectId: project.id, pillarId: project.pillarId ?? "" }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete '${project.title}'?`}
        description="Its tasks stay, without a project. This can't be undone."
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void remove()}
      />
    </>
  );
}
