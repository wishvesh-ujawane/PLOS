import { z } from "zod";
import { PROJECT_STAGES, PROJECT_TYPES } from "@/lib/projects";
import { expectedUpdatedAt } from "./expected-version";

/** Projects (API §7.6, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-IN")} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const projectFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  description: optionalText(500),
  notes: optionalText(10_000),
  type: z.enum(PROJECT_TYPES).optional(),
  stage: z.enum(PROJECT_STAGES).optional(),
  pillarId: id.nullable().optional(),
  businessId: id.nullable().optional(),
  milestones: z
    .array(z.string().trim().min(1).max(200, "Keep each milestone under 200 characters."))
    .max(50, "Use at most 50 milestones.")
    .optional(),
  emoji: optionalText(16),
};

export const projectCreateSchema = z.object(projectFields).strict();

export const projectUpdateSchema = z
  .object({ ...projectFields, title: projectFields.title.optional(), expectedUpdatedAt })
  .strict();

export const projectsQuerySchema = z
  .object({
    stage: z.enum(PROJECT_STAGES).optional(),
    pillarId: id.optional(),
    businessId: id.optional(),
  })
  .strict();

export const projectParamsSchema = z.object({ id });

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type ProjectsQuery = z.infer<typeof projectsQuerySchema>;
