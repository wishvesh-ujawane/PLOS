import "server-only";
import type { LearningItem } from "@/generated/prisma/client";
import { fromDbDate, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXAM_ALERT_DAYS, VOUCHER_ALERT_DAYS, alertsApply, daysWithin } from "@/lib/learning";
import type {
  LearningCreateInput,
  LearningStatus,
  LearningUpdateInput,
} from "@/lib/validations/learning";
import { assertSaved, atVersion } from "@/lib/versions";

/**
 * Learning items (PRD FR-LRN-01..02, API §7.14). Certifications may carry an
 * exam date and a voucher; alerts are derived here and by the nudge detectors.
 */
const NOT_FOUND = "This learning item doesn't exist.";

export interface LearningItemDto {
  id: string;
  title: string;
  type: LearningItem["type"];
  status: LearningItem["status"];
  pillarId: string | null;
  provider: string | null;
  url: string | null;
  notes: string | null;
  level: string | null;
  progress: number;
  totalUnits: number | null;
  doneUnits: number | null;
  startedOn: string | null;
  completedOn: string | null;
  examDate: string | null;
  /** Money string, e.g. "150.00" (API §3). */
  voucherValue: string | null;
  voucherCurrency: string | null;
  voucherExpiresOn: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Derived (FR-LRN-02): days left when within the alert window, else null. */
  examInDays: number | null;
  voucherExpiresInDays: number | null;
}

const day = (d: Date | null) => (d ? fromDbDate(d) : null);

function toDto(item: LearningItem, today = todayIst()): LearningItemDto {
  const examDate = day(item.examDate);
  const voucherExpiresOn = day(item.voucherExpiresOn);
  const alerts = alertsApply(item.status, item.archivedAt !== null);
  return {
    id: item.id,
    title: item.title,
    type: item.type,
    status: item.status,
    pillarId: item.pillarId,
    provider: item.provider,
    url: item.url,
    notes: item.notes,
    level: item.level,
    progress: item.progress,
    totalUnits: item.totalUnits,
    doneUnits: item.doneUnits,
    startedOn: day(item.startedOn),
    completedOn: day(item.completedOn),
    examDate,
    voucherValue: item.voucherValue?.toFixed(2) ?? null,
    voucherCurrency: item.voucherCurrency,
    voucherExpiresOn,
    archivedAt: item.archivedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    examInDays: alerts ? daysWithin(examDate, today, EXAM_ALERT_DAYS) : null,
    voucherExpiresInDays: alerts ? daysWithin(voucherExpiresOn, today, VOUCHER_ALERT_DAYS) : null,
  };
}

export async function listLearning(
  userId: string,
  options: { status?: LearningStatus; pillarId?: string; includeArchived?: boolean } = {},
): Promise<LearningItemDto[]> {
  const rows = await prisma.learningItem.findMany({
    where: {
      userId,
      ...(options.includeArchived ? {} : { archivedAt: null }),
      ...(options.status ? { status: options.status } : {}),
      ...(options.pillarId ? { pillarId: options.pillarId } : {}),
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }, { id: "asc" }],
  });
  const today = todayIst();
  return rows.map((r) => toDto(r, today));
}

function invalid(field: string, message: string): never {
  throw new AppError("VALIDATION_FAILED", message, { fields: { [field]: message } });
}

async function checkPillar(userId: string, pillarId: string | null | undefined) {
  if (!pillarId) return;
  const pillar = await prisma.pillar.findFirst({
    where: { id: pillarId, userId },
    select: { key: true },
  });
  if (!pillar) throw new AppError("NOT_FOUND", "This pillar doesn't exist.");
  if (pillar.key !== "LEARNING" && pillar.key !== "CAREER") {
    invalid("pillarId", "Choose the Learning or Career pillar.");
  }
}

interface Shape {
  type: LearningItem["type"];
  status: LearningItem["status"];
  progress: number;
  totalUnits: number | null;
  doneUnits: number | null;
  examDate: string | null;
  voucherValue: string | null;
  voucherCurrency: string | null;
  completedOn: string | null;
}

/** Cross-field rules (DATABASE §8.9 CHECKs), reported as field errors before the database sees them. */
function checkShape(s: Shape, today: string): Shape {
  if (s.doneUnits !== null && s.totalUnits !== null && s.doneUnits > s.totalUnits) {
    invalid("doneUnits", "Done can't be more than the total.");
  }
  if (s.examDate && s.type !== "CERTIFICATION") {
    invalid("examDate", "Only certifications have an exam date.");
  }
  if (s.voucherValue !== null && s.voucherCurrency === null) {
    invalid("voucherCurrency", "Choose the voucher's currency.");
  }
  if (s.status === "COMPLETED") {
    return { ...s, progress: 100, completedOn: s.completedOn ?? today };
  }
  return s;
}

async function owned(userId: string, id: string): Promise<LearningItem> {
  const item = await prisma.learningItem.findFirst({ where: { id, userId } });
  if (!item) throw new AppError("NOT_FOUND", NOT_FOUND);
  return item;
}

const dbDate = (d: string | null) => (d ? toDbDate(d) : null);

export async function createLearning(
  userId: string,
  input: LearningCreateInput,
): Promise<LearningItemDto> {
  await checkPillar(userId, input.pillarId);
  const today = todayIst();
  const status = input.status ?? "ACTIVE";
  const s = checkShape(
    {
      type: input.type ?? "COURSE",
      status,
      progress: input.progress ?? 0,
      totalUnits: input.totalUnits ?? null,
      doneUnits: input.doneUnits ?? null,
      examDate: input.examDate ?? null,
      voucherValue: input.voucherValue ?? null,
      voucherCurrency: input.voucherCurrency ?? null,
      completedOn: input.completedOn ?? null,
    },
    today,
  );
  const item = await prisma.learningItem.create({
    data: {
      userId,
      title: input.title,
      pillarId: input.pillarId ?? null,
      provider: input.provider ?? null,
      url: input.url ?? null,
      notes: input.notes ?? null,
      level: input.level ?? null,
      type: s.type,
      status: s.status,
      progress: s.progress,
      totalUnits: s.totalUnits,
      doneUnits: s.doneUnits,
      startedOn: dbDate(input.startedOn ?? (status === "ACTIVE" ? today : null)),
      completedOn: dbDate(s.completedOn),
      examDate: dbDate(s.examDate),
      voucherValue: s.voucherValue,
      voucherCurrency: s.voucherCurrency,
      voucherExpiresOn: dbDate(input.voucherExpiresOn ?? null),
    },
  });
  return toDto(item, today);
}

export async function updateLearning(
  userId: string,
  id: string,
  input: LearningUpdateInput,
): Promise<LearningItemDto> {
  const current = await owned(userId, id);
  await checkPillar(userId, input.pillarId);
  const today = todayIst();
  const pick = <T>(next: T | undefined, now: T) => (next !== undefined ? next : now);
  const s = checkShape(
    {
      type: pick(input.type, current.type),
      status: pick(input.status, current.status),
      progress: pick(input.progress, current.progress),
      totalUnits: pick(input.totalUnits, current.totalUnits),
      doneUnits: pick(input.doneUnits, current.doneUnits),
      examDate: pick(input.examDate, day(current.examDate)),
      voucherValue: pick(input.voucherValue, current.voucherValue?.toFixed(2) ?? null),
      voucherCurrency: pick(input.voucherCurrency, current.voucherCurrency),
      completedOn: pick(input.completedOn, day(current.completedOn)),
    },
    today,
  );
  const reopened = input.status !== undefined && input.status !== "COMPLETED";
  const { archived, startedOn, voucherExpiresOn, expectedUpdatedAt, ...rest } = input;
  const { count } = await prisma.learningItem.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      type: s.type,
      status: s.status,
      progress: s.progress,
      totalUnits: s.totalUnits,
      doneUnits: s.doneUnits,
      examDate: dbDate(s.examDate),
      voucherValue: s.voucherValue,
      voucherCurrency: s.voucherCurrency,
      completedOn: reopened && input.completedOn === undefined ? null : dbDate(s.completedOn),
      ...(startedOn === undefined ? {} : { startedOn: dbDate(startedOn) }),
      ...(voucherExpiresOn === undefined ? {} : { voucherExpiresOn: dbDate(voucherExpiresOn) }),
      ...(archived === undefined
        ? {}
        : { archivedAt: archived ? (current.archivedAt ?? new Date()) : null }),
    },
  });
  assertSaved(count, expectedUpdatedAt, "learning item");
  return toDto(await owned(userId, id), today);
}

export async function deleteLearning(userId: string, id: string): Promise<null> {
  const { count } = await prisma.learningItem.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  return null;
}
