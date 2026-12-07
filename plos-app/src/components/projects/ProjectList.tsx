"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectCard } from "./ProjectCard";
import { ProjectFormDialog } from "./ProjectFormDialog";
import {
  useProjects,
  type ProjectListItem,
  type ProjectStatus,
  type ProjectType,
} from "@/hooks/useProjects";

export function ProjectList() {
  const [status, setStatus] = useState<ProjectStatus | "ALL">("ALL");
  const [type, setType] = useState<ProjectType | "ALL">("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectListItem | undefined>(undefined);

  const { data: projects, isLoading, error } = useProjects({ status, type });

  function openNew() {
    setEditing(undefined);
    setDialogOpen(true);
  }
  function openEdit(p: ProjectListItem) {
    setEditing(p);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Projects</h1>
          <p className="text-xs text-muted-foreground">Work and personal projects in one place.</p>
        </div>
        <Button onClick={openNew} size="sm">
          <Plus className="h-4 w-4" /> New project
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
          className="h-8 w-auto text-xs"
        >
          <option value="ALL">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused</option>
          <option value="ARCHIVED">Archived</option>
          <option value="ABANDONED">Abandoned</option>
        </Select>
        <Select
          value={type}
          onChange={(e) => setType(e.target.value as typeof type)}
          className="h-8 w-auto text-xs"
        >
          <option value="ALL">All types</option>
          <option value="OFFICIAL">Work</option>
          <option value="PERSONAL">Personal</option>
        </Select>
        <span className="ml-auto text-xs text-muted-foreground">
          {projects ? `${projects.length} project${projects.length === 1 ? "" : "s"}` : ""}
        </span>
      </div>

      {isLoading && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load projects: {(error as Error).message}
        </div>
      )}

      {projects && projects.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center">
          <p className="text-sm text-muted-foreground">No projects yet.</p>
          <Button onClick={openNew} size="sm" variant="outline" className="mt-3">
            <Plus className="h-4 w-4" /> Create your first project
          </Button>
        </div>
      )}

      {projects && projects.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} onEdit={() => openEdit(p)} />
          ))}
        </div>
      )}

      <ProjectFormDialog open={dialogOpen} onOpenChange={setDialogOpen} project={editing} />
    </div>
  );
}
