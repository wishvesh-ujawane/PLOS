"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectStatusBadge } from "@/components/projects/ProjectStatusBadge";
import { ProjectFormDialog } from "@/components/projects/ProjectFormDialog";
import { SubTaskList } from "@/components/projects/SubTaskList";
import { useProject, useDeleteProject, type ProjectListItem } from "@/hooks/useProjects";
import { formatDate } from "@/lib/utils";

export function ProjectDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data: project, isLoading, error } = useProject(id);
  const deleteMut = useDeleteProject();
  const [editOpen, setEditOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
        Failed to load project: {(error as Error).message}
      </div>
    );
  }
  if (!project) return <p className="text-sm text-muted-foreground">Project not found.</p>;

  const subtaskCount = project.subtasks.length;
  const done = project.subtasks.filter((s) => s.completed).length;
  const progress = subtaskCount === 0 ? 0 : Math.round((done / subtaskCount) * 100);

  // Build a minimal ProjectListItem to feed the edit dialog
  const editingShape: ProjectListItem = {
    ...project,
    progress,
    subtaskCount,
    subtaskDone: done,
    _count: { tasks: project.tasks.length, subtasks: subtaskCount },
  };

  async function onDelete() {
    if (!confirm("Delete this project and all its subtasks? This cannot be undone.")) return;
    try {
      await deleteMut.mutateAsync(id);
      toast.success("Project deleted");
      router.push("/projects");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const typeColor =
    project.type === "OFFICIAL"
      ? "bg-blue-500/15 text-blue-400"
      : "bg-purple-500/15 text-purple-400";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> Projects
        </Link>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button variant="destructive" size="sm" onClick={onDelete} disabled={deleteMut.isPending}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>
      </div>

      <header className="space-y-3">
        <div className="flex items-start gap-3">
          {project.emoji && <span className="text-3xl leading-none">{project.emoji}</span>}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold">{project.title}</h1>
            {project.description && (
              <p className="mt-1 text-sm text-muted-foreground">{project.description}</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <ProjectStatusBadge status={project.status} />
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${typeColor}`}
          >
            {project.type === "OFFICIAL" ? "Work" : "Personal"}
          </span>
          <span className="text-muted-foreground">Created {formatDate(project.createdAt)}</span>
          <span className="text-muted-foreground">· Updated {formatDate(project.updatedAt)}</span>
        </div>
      </header>

      {subtaskCount > 0 && (
        <div>
          <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
            <span>Progress</span>
            <span>
              {done}/{subtaskCount} · {progress}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Subtasks</CardTitle>
          </CardHeader>
          <CardContent>
            <SubTaskList projectId={id} subtasks={project.subtasks} />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Milestones</CardTitle>
            </CardHeader>
            <CardContent>
              {project.milestones.length === 0 ? (
                <p className="text-xs text-muted-foreground">No milestones set.</p>
              ) : (
                <ol className="space-y-1 text-sm">
                  {project.milestones.map((m, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-muted-foreground">{i + 1}.</span>
                      <span>{m}</span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {project.notes && (
            <Card>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{project.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <ProjectFormDialog open={editOpen} onOpenChange={setEditOpen} project={editingShape} />
    </div>
  );
}
