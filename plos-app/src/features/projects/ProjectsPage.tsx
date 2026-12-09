"use client";

import * as React from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { FilterChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import {
  PROJECT_STAGES,
  STAGE_LABELS,
  TYPE_LABELS,
  focusWarning,
  type ProjectStage,
} from "@/lib/projects";
import { ApiError, apiFetch } from "@/lib/query";
import { cn } from "@/lib/utils";
import { ProjectFormDialog } from "./ProjectFormDialog";
import { useProjectList, useRefreshProjects, type Project } from "./use-projects";

function openTasksText(n: number): string {
  return n === 0 ? "No open tasks" : n === 1 ? "1 open task" : `${n} open tasks`;
}

/** Projects (PRD §7.6, DESIGN §14.3): grouped by stage, Focus now first. */
export function ProjectsPage() {
  const pillars = usePillarOptions();
  const refresh = useRefreshProjects();
  const [pillarId, setPillarId] = React.useState<string | undefined>();
  const list = useProjectList({ pillarId });
  const [creating, setCreating] = React.useState(false);
  const [showArchived, setShowArchived] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pillarName = new Map((pillars.data ?? []).map((p) => [p.id, p.name]));

  async function move(project: Project, stage: ProjectStage) {
    setError(null);
    try {
      await apiFetch(`/api/projects/${project.id}`, { method: "PATCH", body: { stage } });
      await refresh();
      notify(`Moved '${project.title}' to ${STAGE_LABELS[stage]}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't move the project. Try again.");
    }
  }

  function row(p: Project) {
    return (
      <ListRow
        key={p.id}
        href={`/projects/${p.id}`}
        muted={p.stage === "ARCHIVED"}
        leading={
          <span aria-hidden="true" className="grid size-11 place-items-center text-title">
            {p.emoji || "📁"}
          </span>
        }
        title={p.title}
        secondary={
          <>
            <span>{TYPE_LABELS[p.type]}</span>
            {p.pillarId && pillarName.get(p.pillarId) ? (
              <span>{pillarName.get(p.pillarId)}</span>
            ) : null}
            <span>{openTasksText(p.taskCounts.open)}</span>
          </>
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Move '${p.title}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuLabel>Move to</MenuLabel>
              {PROJECT_STAGES.filter((s) => s !== p.stage).map((s) => (
                <MenuItem key={s} onSelect={() => void move(p, s)}>
                  {STAGE_LABELS[s]}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">Do</p>
          <h1 className="text-page font-semibold desktop:text-hero">Projects</h1>
          <p className="text-body text-ink-muted">What you&apos;re building, by stage.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New project
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by pillar">
        {(pillars.data ?? []).map((p) => (
          <FilterChip
            key={p.id}
            selected={pillarId === p.id}
            onClick={() => setPillarId((cur) => (cur === p.id ? undefined : p.id))}
          >
            {p.name}
          </FilterChip>
        ))}
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={list}
        loadingLabel="Loading projects"
        isEmpty={(data) => data.items.length === 0}
        empty={
          <EmptyState
            title={pillarId ? "No projects for this pillar." : "No projects yet."}
            description="Group related tasks into a project and pick one to focus on."
            action={<Button onClick={() => setCreating(true)}>New project</Button>}
          />
        }
      >
        {(data) => {
          const active = data.items.filter((p) => p.stage !== "ARCHIVED" && p.stage !== "PARKED");
          const warning = pillarId ? null : focusWarning(data.focusCount, active.length);
          const stages = PROJECT_STAGES.filter((s) => s !== "ARCHIVED" || showArchived);
          const archivedCount = data.items.filter((p) => p.stage === "ARCHIVED").length;
          return (
            <div className="space-y-4">
              {warning ? <Notice tone="attention">{warning}</Notice> : null}
              {stages.map((stage) => {
                const items = data.items.filter((p) => p.stage === stage);
                if (items.length === 0) return null;
                return (
                  <section
                    key={stage}
                    aria-label={STAGE_LABELS[stage]}
                    className={cn(
                      stage === "FOCUS" && "rounded-md border border-accent bg-accent-soft/40 p-3",
                    )}
                  >
                    <h2 className="mb-1 text-eyebrow font-semibold uppercase text-ink-muted">
                      {STAGE_LABELS[stage]}
                    </h2>
                    <ul aria-label={`${STAGE_LABELS[stage]} projects`}>{items.map(row)}</ul>
                  </section>
                );
              })}
              {archivedCount > 0 ? (
                <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
                  {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
                </Button>
              ) : null}
            </div>
          );
        }}
      </QueryRegion>

      <ProjectFormDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
