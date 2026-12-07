"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import { useUpdateProject, type ProjectListItem, type ProjectStatus } from "@/hooks/useProjects";
import { formatDate } from "@/lib/utils";

interface Props {
  project: ProjectListItem;
  onEdit: () => void;
}

const STALL_DAYS = 14;

export function ProjectCard({ project, onEdit }: Props) {
  const updateMut = useUpdateProject(project.id);

  const stalled =
    project.status === "ACTIVE" &&
    Date.now() - new Date(project.updatedAt).getTime() > STALL_DAYS * 86_400_000;

  const typeColor =
    project.type === "OFFICIAL"
      ? "bg-blue-500/15 text-blue-400"
      : "bg-purple-500/15 text-purple-400";

  async function onStatusChange(next: ProjectStatus) {
    if (next === project.status) return;
    try {
      await updateMut.mutateAsync({ status: next });
      toast.success(`Status → ${next.toLowerCase()}`);
    } catch (err) {
      toast.error(`Update failed: ${(err as Error).message}`);
    }
  }

  return (
    <Card className="group relative transition hover:border-primary/40">
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
        <Link href={`/projects/${project.id}`} className="flex min-w-0 flex-1 items-start gap-2">
          {project.emoji && (
            <span className="text-lg leading-none" aria-hidden>
              {project.emoji}
            </span>
          )}
          <div className="min-w-0">
            <CardTitle className="truncate text-sm">{project.title}</CardTitle>
            {project.description && (
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                {project.description}
              </p>
            )}
          </div>
        </Link>
        <button
          type="button"
          onClick={onEdit}
          className="rounded-md p-1 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-surface-sunken hover:text-foreground"
          aria-label="Edit project"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <ProjectStatusBadge status={project.status} />
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${typeColor}`}
          >
            {project.type === "OFFICIAL" ? "Work" : "Personal"}
          </span>
          {stalled && <Badge variant="warning">Stalled {STALL_DAYS}d+</Badge>}
          <Select
            value={project.status}
            onChange={(e) => onStatusChange(e.target.value as ProjectStatus)}
            disabled={updateMut.isPending}
            className="ml-auto h-6 w-auto py-0 text-[10px]"
            aria-label="Change status"
          >
            <option value="ACTIVE">Active</option>
            <option value="PAUSED">Paused</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ABANDONED">Abandoned</option>
          </Select>
        </div>

        {project.subtaskCount > 0 ? (
          <div>
            <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wide text-muted-foreground">
              <span>Subtasks</span>
              <span>
                {project.subtaskDone}/{project.subtaskCount} · {project.progress}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${project.progress}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">No subtasks yet</p>
        )}

        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>
            {project._count.tasks} task{project._count.tasks === 1 ? "" : "s"}
          </span>
          <span>Updated {formatDate(project.updatedAt)}</span>
        </div>
      </CardContent>
    </Card>
  );
}
