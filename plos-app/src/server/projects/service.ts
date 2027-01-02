import "server-only";
import type { Project } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PROJECT_STAGES } from "@/lib/projects";
import type {
  ProjectCreateInput,
  ProjectUpdateInput,
  ProjectsQuery,
} from "@/lib/validations/project";
import { assertSaved, atVersion } from "@/lib/versions";
import { removeLinks } from "@/server/links/remove";
import { listTasks, type TaskDto } from "@/server/tasks/service";

/**
 * Projects (PRD FR-PRJ-01..02, API §7.6). Every id is looked up with the
 * owner; anything not owned is NOT_FOUND (API §2.2).
 */
const PROJECT_NOT_FOUND = "This project doesn't exist.";
const DETAIL_TASK_LIMIT = 50;

export interface ProjectDto {
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  type: Project["type"];
  stage: Project["stage"];
  pillarId: string | null;
  businessId: string | null;
  milestones: string[];
  emoji: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived: open and completed tasks linked to the project. */
  taskCounts: { open: number; done: number };
}

export interface ProjectDetailDto extends ProjectDto {
  /** Open tasks, in the Tasks "All" order (≤50). */
  tasks: TaskDto[];
}

type Counts = Map<string, { open: number; done: number }>;

async function taskCounts(userId: string, projectIds: string[]): Promise<Counts> {
  const counts: Counts = new Map(projectIds.map((id) => [id, { open: 0, done: 0 }]));
  if (projectIds.length === 0) return counts;
  const [open, done] = await Promise.all([
    prisma.task.groupBy({
      by: ["projectId"],
      where: { userId, projectId: { in: projectIds }, completedAt: null },
      _count: { _all: true },
    }),
    prisma.task.groupBy({
      by: ["projectId"],
      where: { userId, projectId: { in: projectIds }, completedAt: { not: null } },
      _count: { _all: true },
    }),
  ]);
  for (const r of open) counts.get(r.projectId!)!.open = r._count._all;
  for (const r of done) counts.get(r.projectId!)!.done = r._count._all;
  return counts;
}

function toProjectDto(p: Project, counts: Counts): ProjectDto {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    notes: p.notes,
    type: p.type,
    stage: p.stage,
    pillarId: p.pillarId,
    businessId: p.businessId,
    milestones: p.milestones,
    emoji: p.emoji,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    taskCounts: counts.get(p.id) ?? { open: 0, done: 0 },
  };
}

const STAGE_RANK = new Map<string, number>(PROJECT_STAGES.map((s, i) => [s, i]));

/** FOCUS first, then Live, Idea, Parked, Archived; most recently changed first within a stage. */
export async function listProjects(
  userId: string,
  query: ProjectsQuery = {},
): Promise<{ items: ProjectDto[]; focusCount: number }> {
  const [rows, focusCount] = await Promise.all([
    prisma.project.findMany({
      where: {
        userId,
        ...(query.stage ? { stage: query.stage } : {}),
        ...(query.pillarId ? { pillarId: query.pillarId } : {}),
        ...(query.businessId ? { businessId: query.businessId } : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    }),
    prisma.project.count({ where: { userId, stage: "FOCUS" } }),
  ]);
  rows.sort((a, b) => STAGE_RANK.get(a.stage)! - STAGE_RANK.get(b.stage)!);
  const counts = await taskCounts(
    userId,
    rows.map((p) => p.id),
  );
  return { items: rows.map((p) => toProjectDto(p, counts)), focusCount };
}

async function ownedProject(userId: string, id: string): Promise<Project> {
  const project = await prisma.project.findFirst({ where: { id, userId } });
  if (!project) throw new AppError("NOT_FOUND", PROJECT_NOT_FOUND);
  return project;
}

export async function getProject(userId: string, id: string): Promise<ProjectDetailDto> {
  const project = await ownedProject(userId, id);
  const [counts, tasks] = await Promise.all([
    taskCounts(userId, [id]),
    listTasks(userId, { view: "ALL", projectId: id, limit: DETAIL_TASK_LIMIT }),
  ]);
  return { ...toProjectDto(project, counts), tasks: tasks.items };
}

/** Linked ids must belong to the owner (API §2.2 rule 3). */
async function checkLinks(
  userId: string,
  links: { pillarId?: string | null; businessId?: string | null },
) {
  if (links.pillarId) {
    const pillar = await prisma.pillar.findFirst({
      where: { id: links.pillarId, userId },
      select: { id: true },
    });
    if (!pillar) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  }
  if (links.businessId) {
    const business = await prisma.business.findFirst({
      where: { id: links.businessId, userId },
      select: { id: true },
    });
    if (!business) throw new AppError("NOT_FOUND", "This business doesn't exist.");
  }
}

export async function createProject(
  userId: string,
  input: ProjectCreateInput,
): Promise<ProjectDto> {
  await checkLinks(userId, input);
  const project = await prisma.project.create({
    data: {
      userId,
      title: input.title,
      description: input.description ?? null,
      notes: input.notes ?? null,
      type: input.type ?? "PERSONAL",
      stage: input.stage ?? "IDEA",
      pillarId: input.pillarId ?? null,
      businessId: input.businessId ?? null,
      milestones: input.milestones ?? [],
      emoji: input.emoji ?? null,
    },
  });
  return toProjectDto(project, new Map());
}

export async function updateProject(
  userId: string,
  id: string,
  input: ProjectUpdateInput,
): Promise<ProjectDto> {
  await ownedProject(userId, id);
  await checkLinks(userId, input);
  const { expectedUpdatedAt, ...fields } = input;
  const { count } = await prisma.project.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: fields,
  });
  assertSaved(count, expectedUpdatedAt, "project");
  return toProjectDto(await ownedProject(userId, id), await taskCounts(userId, [id]));
}

/** Deletes the project; its tasks stay, without a project. */
export async function deleteProject(userId: string, id: string): Promise<null> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.project.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", PROJECT_NOT_FOUND);
    await removeLinks(tx, userId, "project", id);
  });
  return null;
}
