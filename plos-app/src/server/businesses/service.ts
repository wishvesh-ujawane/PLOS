import "server-only";
import { Prisma, type Business, type BusinessChecklistItem } from "@/generated/prisma/client";
import { DEFAULT_CHECKLIST, type BusinessStage } from "@/lib/businesses";
import { addDays, fromDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sumMoney, toMoneyString } from "@/lib/money";
import type {
  BusinessCreateInput,
  BusinessUpdateInput,
  ChecklistCreateInput,
  ChecklistUpdateInput,
} from "@/lib/validations/business";
import { assertSaved, atVersion } from "@/lib/versions";
import { approvalsForSource, type ApprovalDto } from "@/server/approvals/service";
import {
  businessMonthly,
  businessTotals,
  linkBusinessTag,
  type BusinessMoney,
} from "@/server/finance/service";
import { removeLinks } from "@/server/links/remove";
import { kpiValues, kpisWithEntries, lastKpiUpdates, unlinkKpiGoals, type KpiDto } from "./kpis";

/**
 * Businesses (PRD §7.10, API §7.12): CRUD, stages with an exit checklist per
 * stage, profit and loss from `#biz-` tagged transactions and the
 * second-income tile. Every id is looked up with the owner (API §2.2).
 */
export const BUSINESS_NOT_FOUND = "This business doesn't exist.";
const SLUG_TAKEN = "You already use this slug for another business.";
const PNL_MONTHS = 6;
const LIST_DAYS = 30;
const LINKED_TASK_LIMIT = 50;

export interface BusinessDto {
  id: string;
  name: string;
  slug: string;
  url: string | null;
  type: Business["type"];
  stage: Business["stage"];
  pitch: string | null;
  northStarKpiId: string | null;
  revenueTarget: string | null;
  status: Business["status"];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSummaryDto extends BusinessDto {
  northStar: {
    kpiId: string;
    name: string;
    unit: string;
    value: number | null;
    target: number | null;
    points: Array<{ weekStart: string; value: number }>;
  } | null;
  incomeLast30: string;
  profitLast30: string;
  lastActivityAt: string | null;
}

export interface ChecklistItemDto {
  id: string;
  businessId: string;
  stage: Business["stage"];
  text: string;
  doneAt: string | null;
  sortOrder: number;
}

export interface BusinessDetailDto extends BusinessDto {
  checklist: ChecklistItemDto[];
  kpis: KpiDto[];
  profitAndLoss: Array<BusinessMoney & { month: string }>;
  projects: Array<{ id: string; title: string; stage: string }>;
  tasks: Array<{ id: string; title: string; dueDate: string | null }>;
  lastActivityAt: string | null;
  /** The coach's next steps still waiting for a decision (FR-BIZ-05). */
  nextSteps: ApprovalDto[];
}

export interface SecondIncome {
  last30Days: string;
  target: string | null;
}

/** The business's coach steps still waiting for a decision. */
export async function pendingSteps(userId: string, businessId: string): Promise<ApprovalDto[]> {
  return (await approvalsForSource(userId, "COACH", businessId)).filter(
    (a) => a.status === "PENDING",
  );
}

export function toBusinessDto(b: Business): BusinessDto {
  return {
    id: b.id,
    name: b.name,
    slug: b.slug,
    url: b.url,
    type: b.type,
    stage: b.stage,
    pitch: b.pitch,
    northStarKpiId: b.northStarKpiId,
    revenueTarget: b.revenueTarget ? toMoneyString(b.revenueTarget) : null,
    status: b.status,
    archivedAt: b.archivedAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

function toChecklistDto(c: BusinessChecklistItem): ChecklistItemDto {
  return {
    id: c.id,
    businessId: c.businessId,
    stage: c.stage,
    text: c.text,
    doneAt: c.doneAt?.toISOString() ?? null,
    sortOrder: c.sortOrder,
  };
}

export async function ownedBusiness(userId: string, id: string): Promise<Business> {
  const business = await prisma.business.findFirst({ where: { id, userId } });
  if (!business) throw new AppError("NOT_FOUND", BUSINESS_NOT_FOUND);
  return business;
}

/** Slug → business id, for linking imported rows by `#biz-<slug>` (FR-FIN-13). */
export async function businessIdsBySlug(userId: string): Promise<Map<string, string>> {
  const rows = await prisma.business.findMany({
    where: { userId },
    select: { id: true, slug: true },
  });
  return new Map(rows.map((r) => [r.slug, r.id]));
}

/** Last task done or KPI entry saved per business (FR-BIZ-07 activity). */
export async function lastActivity(userId: string): Promise<Map<string, Date>> {
  const [tasks, kpis] = await Promise.all([
    prisma.task.groupBy({
      by: ["businessId"],
      where: { userId, businessId: { not: null }, completedAt: { not: null } },
      _max: { completedAt: true },
    }),
    lastKpiUpdates(userId),
  ]);
  const latest = new Map<string, Date>();
  const keep = (id: string, at: Date | null | undefined) => {
    if (!at) return;
    const current = latest.get(id);
    if (!current || at > current) latest.set(id, at);
  };
  for (const t of tasks) if (t.businessId) keep(t.businessId, t._max.completedAt);
  for (const [id, at] of kpis) keep(id, at);
  return latest;
}

/** Business income over the last 30 days vs the monthly target (FR-BIZ-06). */
export async function secondIncome(userId: string, today = todayIst()): Promise<SecondIncome> {
  const [totals, user] = await Promise.all([
    businessTotals(userId, addDays(today, -(LIST_DAYS - 1)), today),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { secondIncomeTarget: true } }),
  ]);
  return {
    last30Days: sumMoney([...totals.values()].map((t) => t.income)),
    target: user.secondIncomeTarget ? toMoneyString(user.secondIncomeTarget) : null,
  };
}

export async function listBusinesses(
  userId: string,
  options: { archived?: boolean; today?: string } = {},
): Promise<{ items: BusinessSummaryDto[]; secondIncome: SecondIncome }> {
  const today = options.today ?? todayIst();
  const [rows, totals, activity, income] = await Promise.all([
    prisma.business.findMany({
      where: { userId, archivedAt: options.archived ? { not: null } : null },
      orderBy: [{ status: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
    businessTotals(userId, addDays(today, -(LIST_DAYS - 1)), today),
    lastActivity(userId),
    secondIncome(userId, today),
  ]);
  const kpis = await kpisWithEntries(
    userId,
    rows.flatMap((b) => (b.northStarKpiId ? [b.northStarKpiId] : [])),
    today,
  );
  const byId = new Map(kpis.map((k) => [k.id, k]));
  return {
    items: rows.map((b) => {
      const money = totals.get(b.id);
      const star = b.northStarKpiId ? byId.get(b.northStarKpiId) : undefined;
      return {
        ...toBusinessDto(b),
        northStar: star
          ? {
              kpiId: star.id,
              name: star.name,
              unit: star.unit,
              value: star.entries.at(-1)?.value ?? null,
              target: star.target,
              points: star.entries,
            }
          : null,
        incomeLast30: money?.income ?? "0.00",
        profitLast30: money?.profit ?? "0.00",
        lastActivityAt: activity.get(b.id)?.toISOString() ?? null,
      };
    }),
    secondIncome: income,
  };
}

export async function getBusiness(
  userId: string,
  id: string,
  today = todayIst(),
): Promise<BusinessDetailDto> {
  const business = await ownedBusiness(userId, id);
  const [checklist, kpiRows, pnl, projects, tasks, activity, steps] = await Promise.all([
    prisma.businessChecklistItem.findMany({
      where: { userId, businessId: id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.businessKpi.findMany({
      where: { userId, businessId: id, archivedAt: null },
      select: { id: true },
    }),
    businessMonthly(userId, id, PNL_MONTHS, today),
    prisma.project.findMany({
      where: { userId, businessId: id },
      orderBy: [{ stage: "asc" }, { updatedAt: "desc" }],
      select: { id: true, title: true, stage: true },
    }),
    prisma.task.findMany({
      where: { userId, businessId: id, completedAt: null },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { id: "asc" }],
      take: LINKED_TASK_LIMIT,
      select: { id: true, title: true, dueDate: true },
    }),
    lastActivity(userId),
    pendingSteps(userId, id),
  ]);
  return {
    ...toBusinessDto(business),
    checklist: checklist.map(toChecklistDto),
    kpis: await kpisWithEntries(
      userId,
      kpiRows.map((k) => k.id),
      today,
    ),
    profitAndLoss: pnl,
    projects,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      dueDate: t.dueDate ? fromDbDate(t.dueDate) : null,
    })),
    lastActivityAt: activity.get(id)?.toISOString() ?? null,
    nextSteps: steps,
  };
}

async function checkNorthStar(businessId: string | null, kpiId: string | null | undefined) {
  if (!kpiId) return;
  const kpi = businessId
    ? await prisma.businessKpi.findFirst({
        where: { id: kpiId, businessId, archivedAt: null },
        select: { id: true },
      })
    : null;
  if (!kpi) {
    throw new AppError("VALIDATION_FAILED", "Pick one of this business's KPIs.", {
      fields: { northStarKpiId: "Pick one of this business's KPIs." },
    });
  }
}

function slugConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new AppError("CONFLICT", SLUG_TAKEN, { fields: { slug: SLUG_TAKEN } });
  }
  throw err;
}

/** The default exit checklist for a stage, unless that stage already has items. */
async function prefillChecklist(
  tx: Prisma.TransactionClient,
  userId: string,
  businessId: string,
  stage: BusinessStage,
) {
  const existing = await tx.businessChecklistItem.count({ where: { businessId, stage } });
  if (existing > 0) return;
  await tx.businessChecklistItem.createMany({
    data: DEFAULT_CHECKLIST[stage].map((text, i) => ({
      userId,
      businessId,
      stage,
      text,
      sortOrder: i,
    })),
  });
}

export async function createBusiness(
  userId: string,
  input: BusinessCreateInput,
): Promise<BusinessDto> {
  await checkNorthStar(null, input.northStarKpiId);
  const business = await prisma
    .$transaction(async (tx) => {
      const created = await tx.business.create({
        data: {
          userId,
          name: input.name,
          slug: input.slug,
          url: input.url ?? null,
          type: input.type,
          pitch: input.pitch ?? null,
          revenueTarget: input.revenueTarget ?? null,
          ...(input.status ? { status: input.status } : {}),
        },
      });
      await prefillChecklist(tx, userId, created.id, created.stage);
      return created;
    })
    .catch(slugConflict);
  await linkBusinessTag(userId, business.id, business.slug);
  return toBusinessDto(business);
}

export async function updateBusiness(
  userId: string,
  id: string,
  input: BusinessUpdateInput,
): Promise<BusinessDto> {
  const current = await ownedBusiness(userId, id);
  await checkNorthStar(id, input.northStarKpiId);
  const { archived, expectedUpdatedAt, ...fields } = input;
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;
  const { count } = await prisma.business
    .updateMany({
      where: { id, userId, ...atVersion(expectedUpdatedAt) },
      data: { ...fields, ...(archivedAt === undefined ? {} : { archivedAt }) },
    })
    .catch(slugConflict);
  assertSaved(count, expectedUpdatedAt, "business");
  const business = await ownedBusiness(userId, id);
  if (business.slug !== current.slug) await linkBusinessTag(userId, id, business.slug);
  return toBusinessDto(business);
}

/** Deletes the business; its tasks, projects and transactions stay, unlinked. */
export async function deleteBusiness(userId: string, id: string): Promise<null> {
  const values = await kpiValues(userId);
  const count = await prisma.$transaction(async (tx) => {
    // Goals measured by its KPIs become manual (the goals CHECK needs a KPI for that measure).
    await unlinkKpiGoals(tx, userId, { businessId: id }, values);
    const deleted = (await tx.business.deleteMany({ where: { id, userId } })).count;
    if (deleted > 0) await removeLinks(tx, userId, "business", id);
    return deleted;
  });
  if (count === 0) throw new AppError("NOT_FOUND", BUSINESS_NOT_FOUND);
  return null;
}

/**
 * Moves the stage (FR-BIZ-02, an owner action confirmed in the UI); the new
 * stage gets its default checklist if it has none. Archived businesses can't move.
 */
export async function moveStage(
  userId: string,
  id: string,
  stage: BusinessStage,
): Promise<BusinessDto> {
  const current = await ownedBusiness(userId, id);
  if (current.archivedAt) {
    throw new AppError("CONFLICT", "Unarchive this business to change its stage.");
  }
  if (current.stage === stage) return toBusinessDto(current);
  const business = await prisma.$transaction(async (tx) => {
    const updated = await tx.business.update({ where: { id }, data: { stage } });
    await prefillChecklist(tx, userId, id, stage);
    return updated;
  });
  return toBusinessDto(business);
}

// ── Checklist ───────────────────────────────────────────────────────────────

const ITEM_NOT_FOUND = "This checklist step doesn't exist.";

export async function addChecklistItem(
  userId: string,
  businessId: string,
  input: ChecklistCreateInput,
): Promise<ChecklistItemDto> {
  await ownedBusiness(userId, businessId);
  const last = await prisma.businessChecklistItem.findFirst({
    where: { businessId, stage: input.stage },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const item = await prisma.businessChecklistItem.create({
    data: {
      userId,
      businessId,
      stage: input.stage,
      text: input.text,
      sortOrder: input.sortOrder ?? (last ? last.sortOrder + 1 : 0),
      doneAt: input.done ? new Date() : null,
    },
  });
  return toChecklistDto(item);
}

export async function updateChecklistItem(
  userId: string,
  id: string,
  input: ChecklistUpdateInput,
): Promise<ChecklistItemDto> {
  const item = await prisma.businessChecklistItem.findFirst({ where: { id, userId } });
  if (!item) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  const { done, ...fields } = input;
  const doneAt = done === undefined ? undefined : done ? (item.doneAt ?? new Date()) : null;
  const updated = await prisma.businessChecklistItem.update({
    where: { id },
    data: { ...fields, ...(doneAt === undefined ? {} : { doneAt }) },
  });
  return toChecklistDto(updated);
}

export async function deleteChecklistItem(userId: string, id: string): Promise<null> {
  const { count } = await prisma.businessChecklistItem.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", ITEM_NOT_FOUND);
  return null;
}
