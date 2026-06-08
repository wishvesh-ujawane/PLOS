import { z } from "zod";

const BACKLOG_AREAS = [
  "dashboard",
  "tasks",
  "projects",
  "habits",
  "goals",
  "planning",
  "journal",
  "ideas",
  "health",
  "learning",
  "finance",
  "relations",
  "chat",
  "backlog",
  "settings",
  "ai",
  "other",
] as const;

export const backlogCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  area: z.enum(BACKLOG_AREAS).optional().default("other"),
  priority: z.enum(["P1", "P2", "P3", "P4"]).optional().default("P3"),
  source: z.enum(["CHAT", "MANUAL"]).optional().default("MANUAL"),
  sourceText: z.string().trim().max(8000).optional(),
});

export const backlogUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  area: z.enum(BACKLOG_AREAS).optional(),
  priority: z.enum(["P1", "P2", "P3", "P4"]).optional(),
  status: z.enum(["NEW", "PICKED", "IN_PROGRESS", "SHIPPED", "REJECTED"]).optional(),
});

export type BacklogCreateInput = z.infer<typeof backlogCreateSchema>;
export type BacklogUpdateInput = z.infer<typeof backlogUpdateSchema>;

export const BACKLOG_AREA_OPTIONS = BACKLOG_AREAS;
