import { z } from "zod";

export const ideaCreateSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
});

export const ideaUpdateSchema = ideaCreateSchema.partial().extend({
  archived: z.boolean().optional(),
  promotedToProjectId: z.string().cuid().nullable().optional(),
});

export type IdeaCreateInput = z.infer<typeof ideaCreateSchema>;
export type IdeaUpdateInput = z.infer<typeof ideaUpdateSchema>;
