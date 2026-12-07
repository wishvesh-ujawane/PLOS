import { z } from "zod";

export const BlockKindEnum = z.enum([
  "DEEP_WORK",
  "MEETING",
  "BREAK",
  "EXERCISE",
  "MEAL",
  "COMMUTE",
  "PERSONAL",
  "RITUAL",
  "ADMIN",
  "LEARNING",
  "SLEEP",
  "FLEX",
]);

export const BlockSourceEnum = z.enum(["TEMPLATE", "MANUAL", "AI", "CALENDAR"]);
export const WorkModeEnum = z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]);

const minute = z.number().int().min(0).max(1440);

export const timeBlockBase = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startMin: minute,
  endMin: minute,
  title: z.string().trim().min(1).max(120),
  kind: BlockKindEnum.optional().default("DEEP_WORK"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  notes: z.string().max(2000).nullable().optional(),
  flex: z.boolean().optional().default(true),
  locked: z.boolean().optional().default(false),
  completed: z.boolean().optional().default(false),
  source: BlockSourceEnum.optional().default("MANUAL"),
  projectId: z.string().cuid().nullable().optional(),
  taskId: z.string().cuid().nullable().optional(),
  habitId: z.string().cuid().nullable().optional(),
  templateSlotId: z.string().nullable().optional(),
});

export const timeBlockCreateSchema = timeBlockBase.refine((b) => b.endMin > b.startMin, {
  message: "endMin must be greater than startMin",
  path: ["endMin"],
});

export const timeBlockUpdateSchema = timeBlockBase.partial();

export const templateSlotSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  startMin: minute,
  endMin: minute,
  kind: BlockKindEnum.default("DEEP_WORK"),
  flex: z.boolean().default(true),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  notes: z.string().max(500).nullable().optional(),
  projectId: z.string().cuid().nullable().optional(),
  habitId: z.string().cuid().nullable().optional(),
});

export const templateUpsertSchema = z.object({
  workMode: WorkModeEnum,
  slots: z.array(templateSlotSchema).max(50),
  isDefault: z.boolean().optional().default(true),
});

export const generateDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workMode: WorkModeEnum.optional(), // defaults to user's setting or auto-derive from weekday
  replace: z.boolean().optional().default(false),
});

export const replanSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  // The new busy window (minutes from start of day) — e.g. friends visit 15:00-18:00
  busy: z.object({
    startMin: minute,
    endMin: minute,
    title: z.string().trim().min(1).max(120),
    kind: BlockKindEnum.optional().default("PERSONAL"),
    notes: z.string().max(500).optional(),
  }),
});

export type BlockKind = z.infer<typeof BlockKindEnum>;
export type BlockSource = z.infer<typeof BlockSourceEnum>;
export type TemplateSlot = z.infer<typeof templateSlotSchema>;
export type TimeBlockCreateInput = z.infer<typeof timeBlockCreateSchema>;
export type TimeBlockUpdateInput = z.infer<typeof timeBlockUpdateSchema>;
export type TemplateUpsertInput = z.infer<typeof templateUpsertSchema>;
export type GenerateDayInput = z.infer<typeof generateDaySchema>;
export type ReplanInput = z.infer<typeof replanSchema>;
