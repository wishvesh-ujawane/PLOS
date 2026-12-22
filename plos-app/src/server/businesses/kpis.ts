import "server-only";
import { Prisma, type BusinessKpi } from "@/generated/prisma/client";
import { MAX_ACTIVE_KPIS } from "@/lib/businesses";
import { addDays, fromDbDate, toDbDate, todayIst, weekStart } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { KpiCreateInput, KpiUpdateInput } from "@/lib/validations/business";
import { assertSaved, atVersion } from "@/lib/versions";
import { unlinkGoals } from "@/server/goals/unlink";

/**
 * Business KPIs (PRD FR-BIZ-03, API §7.12): up to 5 active per business,
 * one value per week entered by hand. KPI values are plain numbers, not money.
 */
const KPI_NOT_FOUND = "This KPI doesn't exist.";
const TOO_MANY = `A business can track at most ${MAX_ACTIVE_KPIS} KPIs. Archive one first.`;
const NAME_TAKEN = "This business already has a KPI with that name.";
export const KPI_HISTORY_WEEKS = 12;

export interface KpiEntryDto {
  weekStart: string;
  value: number;
}

export interface KpiDto {
  id: string;
  businessId: string;
  name: string;
  unit: string;
  target: number | null;
  sortOrder: number;
  archivedAt: string | null;
  updatedAt: string;
  /** The last 12 weeks with a value, oldest first. */
  entries: KpiEntryDto[];
}

function toKpiDto(k: BusinessKpi, entries: KpiEntryDto[]): KpiDto {
  return {
    id: k.id,
    businessId: k.businessId,
    name: k.name,
    unit: k.unit,
    target: k.target ? k.target.toNumber() : null,
    sortOrder: k.sortOrder,
    archivedAt: k.archivedAt?.toISOString() ?? null,
    updatedAt: k.updatedAt.toISOString(),
    entries,
  };
}

/** KPIs by id with their recent weekly values. */
export async function kpisWithEntries(
  userId: string,
  ids: string[],
  today = todayIst(),
): Promise<KpiDto[]> {
  if (ids.length === 0) return [];
  const from = addDays(weekStart(today), -7 * (KPI_HISTORY_WEEKS - 1));
  const [kpis, entries] = await Promise.all([
    prisma.businessKpi.findMany({
      where: { userId, id: { in: ids } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.kpiEntry.findMany({
      where: { userId, kpiId: { in: ids }, weekStart: { gte: toDbDate(from) } },
      orderBy: { weekStart: "asc" },
    }),
  ]);
  return kpis.map((k) =>
    toKpiDto(
      k,
      entries
        .filter((e) => e.kpiId === k.id)
        .map((e) => ({ weekStart: fromDbDate(e.weekStart), value: e.value.toNumber() })),
    ),
  );
}

/** Latest KPI entry save per business (activity for FR-BIZ-07). */
export async function lastKpiUpdates(userId: string): Promise<Map<string, Date>> {
  const [kpis, latest] = await Promise.all([
    prisma.businessKpi.findMany({ where: { userId }, select: { id: true, businessId: true } }),
    prisma.kpiEntry.groupBy({ by: ["kpiId"], where: { userId }, _max: { updatedAt: true } }),
  ]);
  const businessOf = new Map(kpis.map((k) => [k.id, k.businessId]));
  const result = new Map<string, Date>();
  for (const row of latest) {
    const businessId = businessOf.get(row.kpiId);
    const at = row._max.updatedAt;
    if (!businessId || !at) continue;
    const current = result.get(businessId);
    if (!current || at > current) result.set(businessId, at);
  }
  return result;
}

async function ownedKpi(userId: string, id: string): Promise<BusinessKpi> {
  const kpi = await prisma.businessKpi.findFirst({ where: { id, userId } });
  if (!kpi) throw new AppError("NOT_FOUND", KPI_NOT_FOUND);
  return kpi;
}

async function assertRoom(businessId: string) {
  const active = await prisma.businessKpi.count({ where: { businessId, archivedAt: null } });
  if (active >= MAX_ACTIVE_KPIS) throw new AppError("CONFLICT", TOO_MANY);
}

function nameConflict(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new AppError("CONFLICT", NAME_TAKEN, { fields: { name: NAME_TAKEN } });
  }
  throw err;
}

export async function createKpi(
  userId: string,
  businessId: string,
  input: KpiCreateInput,
): Promise<KpiDto> {
  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
    select: { id: true },
  });
  if (!business) throw new AppError("NOT_FOUND", "This business doesn't exist.");
  await assertRoom(businessId);
  const kpi = await prisma.businessKpi
    .create({
      data: {
        userId,
        businessId,
        name: input.name,
        unit: input.unit,
        target: input.target ?? null,
        sortOrder: input.sortOrder ?? 0,
      },
    })
    .catch(nameConflict);
  return toKpiDto(kpi, []);
}

export async function updateKpi(
  userId: string,
  id: string,
  input: KpiUpdateInput,
): Promise<KpiDto> {
  const current = await ownedKpi(userId, id);
  const { archived, expectedUpdatedAt, ...fields } = input;
  if (archived === false && current.archivedAt) await assertRoom(current.businessId);
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;
  const { count } = await prisma.businessKpi
    .updateMany({
      where: { id, userId, ...atVersion(expectedUpdatedAt) },
      data: { ...fields, ...(archivedAt === undefined ? {} : { archivedAt }) },
    })
    .catch(nameConflict);
  assertSaved(count, expectedUpdatedAt, "KPI");
  // An archived KPI can't stay the north star.
  if (archivedAt) {
    await prisma.business.updateMany({
      where: { id: current.businessId, userId, northStarKpiId: id },
      data: { northStarKpiId: null },
    });
  }
  const [dto] = await kpisWithEntries(userId, [id]);
  return dto!;
}

/** Goals measured by these KPIs become manual, keeping their last calculated progress. */
export async function unlinkKpiGoals(
  tx: Prisma.TransactionClient,
  userId: string,
  businessKpi: Prisma.BusinessKpiWhereInput,
  values: Awaited<ReturnType<typeof kpiValues>>,
): Promise<void> {
  await unlinkGoals(tx, { userId, businessKpi }, (goal) => {
    const kpi = goal.businessKpiId ? values.get(goal.businessKpiId) : undefined;
    return {
      target: goal.targetValue?.toNumber() ?? kpi?.target ?? null,
      current: kpi?.latest ?? null,
    };
  });
}

/** Goals it measured become manual first (the goals CHECK needs a KPI for that measure). */
export async function deleteKpi(userId: string, id: string): Promise<null> {
  const values = await kpiValues(userId);
  const count = await prisma.$transaction(async (tx) => {
    await unlinkKpiGoals(tx, userId, { id }, values);
    return (await tx.businessKpi.deleteMany({ where: { id, userId } })).count;
  });
  if (count === 0) throw new AppError("NOT_FOUND", KPI_NOT_FOUND);
  return null;
}

/** Latest weekly value and target per KPI (goal measure BUSINESS_KPI, FR-GOL-01). */
export async function kpiValues(
  userId: string,
): Promise<Map<string, { latest: number | null; target: number | null }>> {
  const [kpis, latest] = await Promise.all([
    prisma.businessKpi.findMany({ where: { userId }, select: { id: true, target: true } }),
    prisma.kpiEntry.findMany({
      where: { userId },
      orderBy: { weekStart: "desc" },
      distinct: ["kpiId"],
      select: { kpiId: true, value: true },
    }),
  ]);
  const values = new Map(latest.map((e) => [e.kpiId, e.value.toNumber()]));
  return new Map(
    kpis.map((k) => [
      k.id,
      { latest: values.get(k.id) ?? null, target: k.target ? k.target.toNumber() : null },
    ]),
  );
}

/** Saves the week's value (one per KPI and week; saving again replaces it). */
export async function putKpiEntry(
  userId: string,
  kpiId: string,
  week: string,
  value: number,
  today = todayIst(),
): Promise<KpiEntryDto & { kpiId: string }> {
  await ownedKpi(userId, kpiId);
  if (week > weekStart(today)) {
    throw new AppError("VALIDATION_FAILED", "You can't enter a week that hasn't started.", {
      fields: { weekStart: "You can't enter a week that hasn't started." },
    });
  }
  const entry = await prisma.kpiEntry.upsert({
    where: { kpiId_weekStart: { kpiId, weekStart: toDbDate(week) } },
    create: { userId, kpiId, weekStart: toDbDate(week), value },
    update: { value },
  });
  return { kpiId, weekStart: fromDbDate(entry.weekStart), value: entry.value.toNumber() };
}

export async function listKpiEntries(
  userId: string,
  kpiId: string,
  range: { from?: string; to?: string },
  today = todayIst(),
): Promise<KpiEntryDto[]> {
  await ownedKpi(userId, kpiId);
  const to = range.to ?? today;
  const from = range.from ?? addDays(weekStart(to), -7 * (KPI_HISTORY_WEEKS - 1));
  const rows = await prisma.kpiEntry.findMany({
    where: { userId, kpiId, weekStart: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { weekStart: "asc" },
  });
  return rows.map((e) => ({ weekStart: fromDbDate(e.weekStart), value: e.value.toNumber() }));
}
