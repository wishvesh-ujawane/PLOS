import { z } from "zod";

export const ProjectTypeEnum = z.enum(["OFFICIAL", "PERSONAL"]);
export const ProjectStatusEnum = z.enum(["ACTIVE", "PAUSED", "ARCHIVED", "ABANDONED"]);

export const projectCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  type: ProjectTypeEnum,
  status: ProjectStatusEnum.optional().default("ACTIVE"),
  milestones: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  notes: z.string().max(10_000).optional().or(z.literal("")),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .or(z.literal("")),
  emoji: z.string().max(8).optional().or(z.literal("")),
});

export const projectUpdateSchema = projectCreateSchema.partial();

export const subtaskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

export const subtaskUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  completed: z.boolean().optional(),
  order: z.number().int().optional(),
});

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type SubtaskCreateInput = z.infer<typeof subtaskCreateSchema>;
export type SubtaskUpdateInput = z.infer<typeof subtaskUpdateSchema>;
