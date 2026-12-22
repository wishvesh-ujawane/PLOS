import type {
  Business,
  BusinessDetail,
  BusinessSummary,
  SecondIncome,
} from "@/features/businesses/use-businesses";
import { approvalSchema } from "~/features/approvals/schemas";
import { BUSINESS_STAGES, BUSINESS_STATUSES, BUSINESS_TYPES } from "@/lib/businesses";
import { businessUpdateSchema, type BusinessUpdateInput } from "@/lib/validations/business";
import { z } from "zod";
import type { QueuedChange } from "~/lib/sync/outbox";
import { definedOnly, type EditRule } from "~/lib/sync/overlay";
import { madeOn, queueAction } from "~/lib/sync/registry";

/** Businesses (API §7.12), checked on arrival and typed against the web's DTOs. */
const entry = z.object({ weekStart: z.string(), value: z.number() });
const businessShape = {
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  url: z.string().nullable(),
  type: z.enum(BUSINESS_TYPES),
  stage: z.enum(BUSINESS_STAGES),
  pitch: z.string().nullable(),
  northStarKpiId: z.string().nullable(),
  revenueTarget: z.string().nullable(),
  status: z.enum(BUSINESS_STATUSES),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
};
export const businessListSchema: z.ZodType<BusinessSummary[]> = z.array(
  z.object({
    ...businessShape,
    northStar: z
      .object({
        kpiId: z.string(),
        name: z.string(),
        unit: z.string(),
        value: z.number().nullable(),
        target: z.number().nullable(),
        points: z.array(entry),
      })
      .nullable(),
    incomeLast30: z.string(),
    profitLast30: z.string(),
    lastActivityAt: z.string().nullable(),
  }),
);
export const secondIncomeSchema: z.ZodType<SecondIncome> = z.object({
  last30Days: z.string(),
  target: z.string().nullable(),
});
export const businessDetailSchema: z.ZodType<BusinessDetail> = z.object({
  ...businessShape,
  checklist: z.array(
    z.object({
      id: z.string(),
      businessId: z.string(),
      stage: z.enum(BUSINESS_STAGES),
      text: z.string(),
      doneAt: z.string().nullable(),
      sortOrder: z.number(),
    }),
  ),
  kpis: z.array(
    z.object({
      id: z.string(),
      businessId: z.string(),
      name: z.string(),
      unit: z.string(),
      target: z.number().nullable(),
      sortOrder: z.number(),
      archivedAt: z.string().nullable(),
      updatedAt: z.string().optional(),
      entries: z.array(entry),
    }),
  ),
  profitAndLoss: z.array(
    z.object({ month: z.string(), income: z.string(), expenses: z.string(), profit: z.string() }),
  ),
  projects: z.array(z.object({ id: z.string(), title: z.string(), stage: z.string() })),
  tasks: z.array(z.object({ id: z.string(), title: z.string(), dueDate: z.string().nullable() })),
  lastActivityAt: z.string().nullable(),
  nextSteps: z.array(approvalSchema),
});
export type { Business, BusinessDetail, BusinessSummary, SecondIncome };

/**
 * Edits to businesses work offline (PRD FR-MOB-04): the business's fields,
 * ticking a checklist item and a KPI's weekly value. Adding a business, a KPI
 * or a checklist item, moving the stage and the AI coach are online-only.
 */
export const editBusiness = queueAction<{
  id: string;
  name: string;
  patch: BusinessUpdateInput;
  /** The business as the form showed it; left out by quick actions. */
  from?: Business;
}>("business.update", {
  build: ({ id, name, patch, from }) => ({
    method: "PATCH",
    path: `/api/businesses/${id}`,
    body: patch,
    label: `Business: ${name}`,
    ...madeOn(from, patch),
  }),
});

export const setChecklistDone = queueAction<{ id: string; text: string; done: boolean }>(
  "business.checklist",
  {
    build: ({ id, text, done }) => ({
      method: "PATCH",
      path: `/api/checklist-items/${id}`,
      body: { done },
      label: `Checklist: ${text}`,
    }),
  },
);

export const recordKpi = queueAction<{
  id: string;
  name: string;
  weekStart: string;
  value: number;
}>("business.kpi", {
  build: ({ id, name, weekStart, value }) => ({
    method: "PUT",
    path: `/api/kpis/${id}/entries/${weekStart}`,
    body: { value },
    label: `${name}: week of ${weekStart}`,
  }),
});

export const businessEdits: EditRule<Business> = {
  action: editBusiness.name,
  path: /^\/api\/businesses\/([^/]+)$/,
  patch: (body) => {
    const parsed = businessUpdateSchema.safeParse(body);
    if (!parsed.success) return null;
    const { archived, ...fields } = parsed.data;
    return {
      ...definedOnly({
        name: fields.name,
        url: fields.url,
        pitch: fields.pitch,
        status: fields.status,
      }),
      // Only whether it's archived is shown; the server sets the real time.
      ...(archived !== undefined ? { archivedAt: archived ? "waiting" : null } : {}),
    };
  },
};

const CHECKLIST_PATH = /^\/api\/checklist-items\/([^/]+)$/;
const KPI_PATH = /^\/api\/kpis\/([^/]+)\/entries\/(\d{4}-\d{2}-\d{2})$/;

/** A business's checklist ticks and KPI values from this phone, not yet sent. Pure. */
export function withWaitingBusinessParts(
  detail: BusinessDetail,
  waiting: readonly QueuedChange[],
): BusinessDetail {
  let next = detail;
  for (const change of waiting) {
    // A plain object body is read by field name; anything else has nothing to apply.
    const body =
      change.body !== null && typeof change.body === "object"
        ? (change.body as Record<string, unknown>)
        : {};
    const item = CHECKLIST_PATH.exec(change.path)?.[1];
    if (change.action === setChecklistDone.name && item && typeof body.done === "boolean") {
      const done = body.done;
      next = {
        ...next,
        checklist: next.checklist.map((c) =>
          c.id === item ? { ...c, doneAt: done ? (c.doneAt ?? change.createdAt) : null } : c,
        ),
      };
    }
    const kpi = KPI_PATH.exec(change.path);
    if (change.action === recordKpi.name && kpi && typeof body.value === "number") {
      const [, kpiId, weekStart] = kpi;
      const value = body.value;
      next = {
        ...next,
        kpis: next.kpis.map((k) =>
          k.id === kpiId
            ? {
                ...k,
                entries: [
                  ...k.entries.filter((e) => e.weekStart !== weekStart),
                  { weekStart: weekStart ?? "", value },
                ].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
              }
            : k,
        ),
      };
    }
  }
  return next;
}
