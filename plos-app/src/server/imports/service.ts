import "server-only";
import { Prisma, type ImportBatch } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { runAfterResponse } from "@/lib/http";
import { AppError } from "@/lib/errors";
import type { ImportConfirmInput, MappingsBody } from "@/lib/validations/finance";
import { afterFinanceChange } from "@/server/finance/after";
import { categoryForMapping, updateCategoryIn, upsertAlias } from "@/server/finance/categories";
import {
  buildCsvPreview,
  confirmCsv,
  undoCsv,
  type ConfirmResult,
  type CsvImportPreview,
} from "./finance-clarity/pipeline";
import {
  buildLifeBoardPreview,
  confirmLifeBoard,
  type LifeBoardImportPreview,
  type LifeBoardResult,
} from "./lifeboard/service";
import {
  buildPlannerPreview,
  confirmPlanner,
  type PlannerImportPreview,
  type SnapshotResult,
} from "./planner/service";

/**
 * Import batches for every source (API §7.11): current preview, mappings,
 * confirm, undo, discard, history and the 24-hour preview expiry (DATABASE §16).
 */
const NOT_FOUND = "This import doesn't exist.";
const DEFAULT_LIMIT = 20;

export type ImportPreview = CsvImportPreview | PlannerImportPreview | LifeBoardImportPreview;
type ConfirmOutcome = ConfirmResult | (SnapshotResult & { batchId: string }) | LifeBoardResult;

export interface ImportBatchDto {
  id: string;
  source: ImportBatch["source"];
  formatVersion: string | null;
  status: ImportBatch["status"];
  counts: { rows: number; new: number; duplicate: number; invalid: number };
  totals: Prisma.JsonValue;
  errorCode: string | null;
  expiresAt: string | null;
  appliedAt: string | null;
  createdAt: string;
}

function toBatchDto(b: ImportBatch): ImportBatchDto {
  return {
    id: b.id,
    source: b.source,
    formatVersion: b.formatVersion,
    status: b.status,
    counts: {
      rows: b.rowCount,
      new: b.newCount,
      duplicate: b.duplicateCount,
      invalid: b.invalidCount,
    },
    totals: b.totals,
    errorCode: b.errorCode,
    expiresAt: b.expiresAt?.toISOString() ?? null,
    appliedAt: b.appliedAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
  };
}

async function ownedBatch(userId: string, id: string): Promise<ImportBatch> {
  const batch = await prisma.importBatch.findFirst({ where: { id, userId } });
  if (!batch) throw new AppError("NOT_FOUND", NOT_FOUND);
  return batch;
}

/** A batch still in preview and not past its 24 hours; an expired one is closed now. */
async function openPreview(userId: string, id: string, now: Date): Promise<ImportBatch> {
  const batch = await ownedBatch(userId, id);
  if (batch.status !== "PREVIEW") throw new AppError("IMPORT_EXPIRED");
  if (batch.expiresAt && batch.expiresAt <= now) {
    await prisma.importBatch.updateMany({
      where: { id, userId, status: "PREVIEW" },
      data: { status: "EXPIRED", preview: Prisma.DbNull },
    });
    throw new AppError("IMPORT_EXPIRED");
  }
  return batch;
}

function previewOf(userId: string, batch: ImportBatch): Promise<ImportPreview> {
  switch (batch.source) {
    case "FINANCE_CLARITY_CSV":
      return buildCsvPreview(userId, batch);
    case "PLANNER_JSON":
      return buildPlannerPreview(batch);
    case "LIFEBOARD_JSON":
      return buildLifeBoardPreview(userId, batch);
    case "PLANNER_SYNC":
    case "PROFILE_MD":
    case "PLOS_EXPORT":
      throw new AppError("IMPORT_INVALID_FORMAT", "This import has no preview.");
    default: {
      const unreachable: never = batch.source;
      throw new AppError("INTERNAL", String(unreachable));
    }
  }
}

export async function getImport(userId: string, id: string, now = new Date()) {
  return previewOf(userId, await openPreview(userId, id, now));
}

/**
 * Saves category mappings (and any new categories) all together or not at all,
 * then returns the fresh preview.
 */
export async function applyMappings(
  userId: string,
  id: string,
  body: MappingsBody,
  now = new Date(),
): Promise<ImportPreview> {
  const batch = await openPreview(userId, id, now);
  if (batch.source !== "FINANCE_CLARITY_CSV") {
    throw new AppError("VALIDATION_FAILED", "Only CSV imports have categories to map.");
  }
  await prisma.$transaction(
    async (tx) => {
      for (const m of body.mappings) {
        let categoryId: string;
        if ("newCategory" in m) {
          categoryId = await categoryForMapping(tx, userId, m.newCategory);
        } else {
          categoryId = m.categoryId;
          if (m.class) await updateCategoryIn(tx, userId, categoryId, { class: m.class });
        }
        await upsertAlias(userId, m.sourceName, categoryId, tx);
      }
    },
    // Up to 200 mappings, a few statements each.
    { timeout: 30_000, maxWait: 10_000 },
  );
  const preview = await buildCsvPreview(userId, batch);
  await prisma.importBatch.update({
    where: { id },
    data: { newCount: preview.counts.new, duplicateCount: preview.counts.duplicate },
  });
  return preview;
}

/** Applies a preview; finance imports then refresh budgets and nudges. */
export async function confirmImport(
  userId: string,
  id: string,
  options: ImportConfirmInput = {},
  now = new Date(),
): Promise<ConfirmOutcome> {
  const batch = await openPreview(userId, id, now);
  let result: ConfirmOutcome;
  switch (batch.source) {
    case "LIFEBOARD_JSON":
      return confirmLifeBoard(userId, batch, now);
    case "FINANCE_CLARITY_CSV":
      result = await confirmCsv(userId, batch, options);
      break;
    case "PLANNER_JSON":
      result = await confirmPlanner(userId, batch, now);
      break;
    default:
      throw new AppError("IMPORT_INVALID_FORMAT", "This import can't be confirmed here.");
  }
  if (result.status !== "UNCHANGED") await runAfterResponse(() => afterFinanceChange(userId));
  return result;
}

/** Takes back an applied Finance Clarity import (FR-FIN-02); budgets and nudges then refresh. */
export async function undoImport(
  userId: string,
  id: string,
): Promise<{ batchId: string; removedCount: number }> {
  const batch = await ownedBatch(userId, id);
  if (batch.source !== "FINANCE_CLARITY_CSV") {
    throw new AppError("CONFLICT", "Only a Finance Clarity import can be undone.");
  }
  if (batch.status !== "APPLIED") {
    throw new AppError("CONFLICT", "This import has no transactions to undo.");
  }
  const result = await undoCsv(userId, id);
  await runAfterResponse(() => afterFinanceChange(userId));
  return result;
}

/** Discards a preview; applied imports stay (their rows are history). */
export async function discardImport(userId: string, id: string): Promise<null> {
  const batch = await ownedBatch(userId, id);
  if (batch.status === "APPLIED") {
    throw new AppError("CONFLICT", "An applied import can't be discarded.");
  }
  await prisma.importBatch.deleteMany({ where: { id, userId, status: { not: "APPLIED" } } });
  return null;
}

export async function listImports(
  userId: string,
  query: {
    source?: ImportBatch["source"] | undefined;
    cursor?: string | undefined;
    limit?: number | undefined;
  },
): Promise<{ items: ImportBatchDto[]; nextCursor: string | null }> {
  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.cursor ? Number(query.cursor) : 0;
  const rows = await prisma.importBatch.findMany({
    where: { userId, ...(query.source ? { source: query.source } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: limit + 1,
  });
  return {
    items: rows.slice(0, limit).map(toBatchDto),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

/** Daily upkeep: previews past their 24 hours become EXPIRED and lose their rows. */
export async function expirePreviews(now: Date): Promise<number> {
  const { count } = await prisma.importBatch.updateMany({
    where: { status: "PREVIEW", expiresAt: { lte: now } },
    data: { status: "EXPIRED", preview: Prisma.DbNull },
  });
  return count;
}

/** When an import from any of `sources` was last applied (System health, F10). */
export async function lastAppliedAt(
  userId: string,
  sources: ImportBatch["source"][],
): Promise<Date | null> {
  const row = await prisma.importBatch.findFirst({
    where: { userId, status: "APPLIED", source: { in: sources } },
    orderBy: { appliedAt: "desc" },
    select: { appliedAt: true },
  });
  return row?.appliedAt ?? null;
}
