import { LEARNING_STATUSES, LEARNING_TYPES } from "@/lib/learning";
import { learningUpdateSchema, type LearningUpdateInput } from "@/lib/validations/learning";
import { z } from "zod";
import { definedOnly, type EditRule } from "~/lib/sync/overlay";
import { madeOn, queueAction } from "~/lib/sync/registry";

/** Learning items (API §7.14). The web declares the shape in its page, so it follows API.md here. */
export const learningItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(LEARNING_TYPES),
  status: z.enum(LEARNING_STATUSES),
  pillarId: z.string().nullable(),
  provider: z.string().nullable(),
  url: z.string().nullable(),
  notes: z.string().nullable(),
  level: z.string().nullable(),
  progress: z.number(),
  totalUnits: z.number().nullable(),
  doneUnits: z.number().nullable(),
  startedOn: z.string().nullable(),
  completedOn: z.string().nullable(),
  examDate: z.string().nullable(),
  voucherValue: z.string().nullable(),
  voucherCurrency: z.string().nullable(),
  voucherExpiresOn: z.string().nullable(),
  archivedAt: z.string().nullable(),
  examInDays: z.number().nullable(),
  voucherExpiresInDays: z.number().nullable(),
  updatedAt: z.string().optional(),
});
export const learningListSchema = z.array(learningItemSchema);
export type LearningItem = z.infer<typeof learningItemSchema>;

export const TYPE_LABELS: Record<LearningItem["type"], string> = {
  COURSE: "Course",
  BOOK: "Book",
  SKILL: "Skill",
  CERTIFICATION: "Certification",
};
export const STATUS_LABELS: Record<LearningItem["status"], string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  DROPPED: "Dropped",
};

/** Edits to learning items work offline (PRD FR-MOB-04); adding and deleting are online-only. */
export const editLearning = queueAction<{
  id: string;
  title: string;
  patch: LearningUpdateInput;
  /** The item as the form showed it; left out by quick actions. */
  from?: LearningItem;
}>("learning.update", {
  build: ({ id, title, patch, from }) => ({
    method: "PATCH",
    path: `/api/learning/${id}`,
    body: patch,
    label: `Learning: ${title}`,
    ...madeOn(from, patch),
  }),
});

export const learningEdits: EditRule<LearningItem> = {
  action: editLearning.name,
  path: /^\/api\/learning\/([^/]+)$/,
  patch: (body) => {
    const parsed = learningUpdateSchema.safeParse(body);
    if (!parsed.success) return null;
    const p = parsed.data;
    return {
      ...definedOnly({
        title: p.title,
        status: p.status,
        progress: p.progress,
        doneUnits: p.doneUnits,
        totalUnits: p.totalUnits,
        provider: p.provider,
        notes: p.notes,
      }),
      // Only whether it's archived is shown; the server sets the real time.
      ...(p.archived !== undefined ? { archivedAt: p.archived ? "waiting" : null } : {}),
    };
  },
};

/** Progress as a share: by units when the item has them, else its percentage. Pure. */
export function progressShare(
  i: Pick<LearningItem, "progress" | "totalUnits" | "doneUnits">,
): number {
  if (i.totalUnits && i.totalUnits > 0) return Math.min((i.doneUnits ?? 0) / i.totalUnits, 1);
  return Math.min(Math.max(i.progress, 0), 100) / 100;
}
