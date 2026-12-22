import type { Project, ProjectDetail } from "@/features/projects/use-projects";
import { PROJECT_STAGES, PROJECT_TYPES } from "@/lib/projects";
import {
  projectCreateSchema,
  projectUpdateSchema,
  type ProjectUpdateInput,
} from "@/lib/validations/project";
import { z } from "zod";
import { taskSchema } from "~/features/tasks/schemas";
import { definedOnly, type EditRule } from "~/lib/sync/overlay";
import { madeOn, queueAction } from "~/lib/sync/registry";

/** Projects (API §7.6), checked on arrival and typed against the web's DTOs. */
const projectShape = {
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  type: z.enum(PROJECT_TYPES),
  stage: z.enum(PROJECT_STAGES),
  pillarId: z.string().nullable(),
  milestones: z.array(z.string()),
  emoji: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  taskCounts: z.object({ open: z.number(), done: z.number() }),
};
export const projectSchema: z.ZodType<Project> = z.object(projectShape);
export const projectListSchema = z.array(projectSchema);
export const projectDetailSchema: z.ZodType<ProjectDetail> = z.object({
  ...projectShape,
  tasks: z.array(taskSchema),
});
export type { Project, ProjectDetail };

/** Editing a project works offline (PRD FR-MOB-04); creating and deleting are online-only. */
export const editProject = queueAction<{
  id: string;
  title: string;
  patch: ProjectUpdateInput;
  /** The project as the form showed it; left out by quick actions. */
  from?: Project;
}>("project.update", {
  build: ({ id, title, patch, from }) => ({
    method: "PATCH",
    path: `/api/projects/${id}`,
    body: patch,
    label: `Project: ${title}`,
    ...madeOn(from, patch),
  }),
});

export const projectEdits: EditRule<Project> = {
  action: editProject.name,
  path: /^\/api\/projects\/([^/]+)$/,
  patch: (body) => {
    const parsed = projectUpdateSchema.safeParse(body);
    if (!parsed.success) return null;
    // The list doesn't show the business, so that field isn't laid over it.
    const fields = { ...parsed.data, businessId: undefined, expectedUpdatedAt: undefined };
    return definedOnly(fields);
  },
};

/** The project form: values as typed, checked with the shared schema. Pure. */
export interface ProjectFormValues {
  title: string;
  description: string;
  notes: string;
  type: Project["type"];
  stage: Project["stage"];
  pillarId: string;
  emoji: string;
  /** One milestone per line. */
  milestones: string;
}

export function formFromProject(p: Project | null): ProjectFormValues {
  return {
    title: p?.title ?? "",
    description: p?.description ?? "",
    notes: p?.notes ?? "",
    type: p?.type ?? "PERSONAL",
    stage: p?.stage ?? "IDEA",
    pillarId: p?.pillarId ?? "",
    emoji: p?.emoji ?? "",
    milestones: (p?.milestones ?? []).join("\n"),
  };
}

export type ProjectFormResult =
  | { ok: true; body: z.infer<typeof projectCreateSchema> }
  | { ok: false; fields: Partial<Record<keyof ProjectFormValues, string>> };

export function checkProjectForm(form: ProjectFormValues): ProjectFormResult {
  const parsed = projectCreateSchema.safeParse({
    title: form.title,
    description: form.description,
    notes: form.notes,
    type: form.type,
    stage: form.stage,
    pillarId: form.pillarId || null,
    emoji: form.emoji,
    milestones: form.milestones
      .split("\n")
      .map((m) => m.trim())
      .filter(Boolean),
  });
  if (parsed.success) return { ok: true, body: parsed.data };
  const fields: Partial<Record<keyof ProjectFormValues, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in form && !(key in fields)) {
      fields[key as keyof ProjectFormValues] = issue.message;
    }
  }
  return { ok: false, fields };
}
