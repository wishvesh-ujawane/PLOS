import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { Prisma, type ImportBatch } from "@/generated/prisma/client";
import { extractBizTags } from "@/lib/businesses";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { toMoneyString } from "@/lib/money";
import type { ImportConfirmInput } from "@/lib/validations/finance";
import { businessIdsBySlug } from "@/server/businesses/service";
import {
  autoClassifiedCounts,
  classTotals,
  classifyRows,
  likelyDuplicates,
  type CategoryTarget,
  type ClassTotals,
  type ClassifiedRow,
  type NoteRuleInput,
  type StoredRow,
} from "./classify";
import { readFinanceClarityCsv, type FormatVersion } from "./csv";
import { parseRow, type InvalidRow, type ParsedRow } from "./rows";

/**
 * Finance Clarity CSV import (ARCHITECTURE §5.3, API §7.11): upload → preview
 * → map → confirm, all-or-nothing. The preview keeps only the parsed rows;
 * classes, mappings and duplicates are worked out again on every read, so a
 * mapping change shows straight away. The raw file is never stored.
 */
export const CSV_MAX_BYTES = 4 * 1024 * 1024;
export const PREVIEW_HOURS = 24;
const MAX_INVALID_LISTED = 200;
const MAX_LIKELY_LISTED = 100;
/** `import_batches.error_code` of an applied import the owner took back (its status is EXPIRED). */
export const UNDONE = "UNDONE";
const SAMPLE_SIZE = 20;
const UNKNOWN_CATEGORY = "Unknown";
const CHUNK = 5_000;

const parsedRowSchema = z.object({
  row: z.number().int(),
  occurredOn: z.string(),
  sourceCategory: z.string(),
  amount: z.string(),
  note: z.string().nullable(),
  noteTruncated: z.boolean(),
  direction: z.enum(["INCOME", "EXPENSE"]),
  savingsCorrection: z.enum(["INCREASE", "SPENT", "TRANSFER"]).nullable(),
  paymentMethod: z.enum(["CASH", "BANK", "CREDIT_CARD", "CREDIT_CARD_PAYMENT"]).nullable(),
  usedCardAlias: z.boolean(),
});

/** What `import_batches.preview` holds for a CSV batch (validated when read). */
const storedCsvPreviewSchema = z.object({
  kind: z.literal("FINANCE_CLARITY_CSV"),
  version: z.enum(["fc-csv-v1", "fc-csv-v2"]),
  rows: z.array(parsedRowSchema),
  invalidRows: z.array(z.object({ row: z.number(), column: z.string(), reason: z.string() })),
  invalidRowCount: z.number().int(),
  notices: z.array(z.string()),
});
type StoredCsvPreview = z.infer<typeof storedCsvPreviewSchema>;

export type AutoRule = "PAYMENT_METHOD" | "SAVINGS_CORRECTION" | "NOTE_RULE";

export interface PreviewSource {
  sourceName: string;
  rowCount: number;
  isUnknownCategory: boolean;
  /** The saved mapping, if any. */
  categoryId: string | null;
  categoryName: string | null;
  categoryClass: ClassifiedRow["class"];
  /** Rows of this source a rule classified before mapping (read-only in the wizard). */
  autoClassified: Array<{ rule: AutoRule; count: number }>;
  mapped: boolean;
}

export interface CsvImportPreview {
  id: string;
  source: "FINANCE_CLARITY_CSV";
  formatVersion: FormatVersion;
  status: ImportBatch["status"];
  expiresAt: string | null;
  /** `new` is what a plain confirm adds; `duplicate` counts the `likelyDuplicate` ones too. */
  counts: {
    rows: number;
    new: number;
    duplicate: number;
    likelyDuplicate: number;
    invalid: number;
  };
  /** New rows that look already imported (same date, amount, direction and note), at most 100. */
  likelyDuplicates: Array<{
    row: number;
    occurredOn: string;
    amount: string;
    direction: ParsedRow["direction"];
    note: string | null;
    sourceCategory: string;
    /** The PLOS category of the transaction it looks like. */
    existingCategory: string;
  }>;
  invalidRows: InvalidRow[];
  autoClassified: Array<{ rule: AutoRule; count: number }>;
  unmappedSources: Array<{ sourceName: string; rowCount: number; isUnknownCategory: boolean }>;
  sources: PreviewSource[];
  totals: ClassTotals;
  sample: Array<{
    row: number;
    occurredOn: string;
    sourceCategory: string;
    amount: string;
    note: string | null;
    direction: ParsedRow["direction"];
    paymentMethod: ParsedRow["paymentMethod"];
    savingsCorrection: ParsedRow["savingsCorrection"];
    class: ClassifiedRow["class"];
    duplicate: boolean;
    likelyDuplicate: boolean;
  }>;
  notices: string[];
}

export function contentHash(text: string): string {
  const normal = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return createHash("sha256").update(normal).digest("hex");
}

export function readStoredCsv(batch: ImportBatch): StoredCsvPreview {
  const parsed = storedCsvPreviewSchema.safeParse(batch.preview);
  if (!parsed.success) throw new AppError("IMPORT_EXPIRED");
  return parsed.data;
}

async function mappingContext(userId: string) {
  const [aliases, rules, categories] = await Promise.all([
    prisma.financeCategoryAlias.findMany({
      where: { userId },
      select: { sourceName: true, category: { select: { id: true, class: true } } },
    }),
    prisma.financeNoteRule.findMany({
      where: { userId },
      select: { pattern: true, class: true, categoryId: true, priority: true },
    }),
    prisma.financeCategory.findMany({ where: { userId }, select: { id: true, name: true } }),
  ]);
  const aliasMap = new Map<string, CategoryTarget>(
    aliases.map((a) => [a.sourceName, { categoryId: a.category.id, class: a.category.class }]),
  );
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return { aliases: aliasMap, noteRules: rules as NoteRuleInput[], names };
}

/** Fingerprints the owner already has (read in chunks; the list can be long). */
async function existingFingerprints(
  db: Pick<typeof prisma, "financeTransaction">,
  userId: string,
  prints: readonly string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < prints.length; i += CHUNK) {
    const rows = await db.financeTransaction.findMany({
      where: { userId, fingerprint: { in: prints.slice(i, i + CHUNK) } },
      select: { fingerprint: true },
    });
    for (const r of rows) found.add(r.fingerprint);
  }
  return found;
}

/**
 * Which of the file's rows are already in PLOS (`existing`, by fingerprint)
 * and which only look like it (`likely`, skipped unless the owner says otherwise).
 */
async function findDuplicates(
  db: Pick<typeof prisma, "financeTransaction">,
  userId: string,
  classified: readonly ClassifiedRow[],
): Promise<{ existing: Set<string>; likely: Map<string, StoredRow> }> {
  const existing = await existingFingerprints(
    db,
    userId,
    classified.map((r) => r.fingerprint),
  );
  const days = classified
    .filter((r) => !existing.has(r.fingerprint))
    .map((r) => r.occurredOn)
    .sort();
  if (days.length === 0) return { existing, likely: new Map() };
  const stored = await db.financeTransaction.findMany({
    where: { userId, occurredOn: { gte: toDbDate(days[0]!), lte: toDbDate(days.at(-1)!) } },
    select: {
      fingerprint: true,
      occurredOn: true,
      direction: true,
      amount: true,
      note: true,
      category: { select: { name: true } },
    },
  });
  const likely = likelyDuplicates(
    classified,
    stored.map(({ category, ...s }) => ({
      ...s,
      occurredOn: fromDbDate(s.occurredOn),
      amount: toMoneyString(s.amount),
      categoryName: category.name,
    })),
  );
  return { existing, likely };
}

const likelyNotice = (count: number) =>
  `${count} row${count === 1 ? " looks" : "s look"} already imported (same date, amount and note, but another category or payment method), so ${count === 1 ? "it's" : "they're"} skipped unless you choose to include ${count === 1 ? "it" : "them"}.`;

function notesFor(rows: readonly ParsedRow[]): string[] {
  const notices: string[] = [];
  const alias = rows.filter((r) => r.usedCardAlias).length;
  if (alias > 0) {
    notices.push(
      `${alias} row${alias === 1 ? "" : "s"} used the payment method "card-purchase", read as a card purchase (credit-card).`,
    );
  }
  const cut = rows.filter((r) => r.noteTruncated).length;
  if (cut > 0) {
    notices.push(
      `${cut} note${cut === 1 ? " was" : "s were"} longer than 500 characters and will be cut short.`,
    );
  }
  if (rows.length === 0) notices.push("The file has no transactions.");
  return notices;
}

/** Builds the preview from the stored rows and the owner's current mappings. */
export async function buildCsvPreview(
  userId: string,
  batch: ImportBatch,
): Promise<CsvImportPreview> {
  const stored = readStoredCsv(batch);
  const ctx = await mappingContext(userId);
  const classified = classifyRows(stored.rows, { version: stored.version, ...ctx });
  const { existing, likely } = await findDuplicates(prisma, userId, classified);
  const fresh = classified.filter(
    (r) => !existing.has(r.fingerprint) && !likely.has(r.fingerprint),
  );

  const bySource = new Map<string, ClassifiedRow[]>();
  for (const r of classified) {
    bySource.set(r.sourceCategory, [...(bySource.get(r.sourceCategory) ?? []), r]);
  }
  const sources: PreviewSource[] = [...bySource.entries()].map(([sourceName, rows]) => {
    const alias = ctx.aliases.get(sourceName) ?? null;
    return {
      sourceName,
      rowCount: rows.length,
      isUnknownCategory: sourceName === UNKNOWN_CATEGORY,
      categoryId: alias?.categoryId ?? null,
      categoryName: alias ? (ctx.names.get(alias.categoryId) ?? null) : null,
      categoryClass: alias?.class ?? null,
      autoClassified: autoClassifiedCounts(rows, stored.version, ctx.noteRules),
      mapped: rows.every((r) => r.categoryId !== null && r.class !== null),
    };
  });
  // Unmapped first, then by name (DESIGN §9.5).
  sources.sort(
    (a, b) => Number(a.mapped) - Number(b.mapped) || a.sourceName.localeCompare(b.sourceName),
  );

  return {
    id: batch.id,
    source: "FINANCE_CLARITY_CSV",
    formatVersion: stored.version,
    status: batch.status,
    expiresAt: batch.expiresAt?.toISOString() ?? null,
    counts: {
      rows: stored.rows.length + stored.invalidRowCount,
      new: fresh.length,
      duplicate: classified.length - fresh.length,
      likelyDuplicate: likely.size,
      invalid: stored.invalidRowCount,
    },
    likelyDuplicates: classified
      .filter((r) => likely.has(r.fingerprint))
      .slice(0, MAX_LIKELY_LISTED)
      .map((r) => ({
        row: r.row,
        occurredOn: r.occurredOn,
        amount: r.amount,
        direction: r.direction,
        note: r.note,
        sourceCategory: r.sourceCategory,
        existingCategory: likely.get(r.fingerprint)!.categoryName,
      })),
    invalidRows: stored.invalidRows.slice(0, MAX_INVALID_LISTED),
    autoClassified: autoClassifiedCounts(stored.rows, stored.version, ctx.noteRules),
    unmappedSources: sources
      .filter((s) => !s.mapped)
      .map(({ sourceName, rowCount, isUnknownCategory }) => ({
        sourceName,
        rowCount,
        isUnknownCategory,
      })),
    sources,
    totals: classTotals(fresh),
    sample: classified.slice(0, SAMPLE_SIZE).map((r) => ({
      row: r.row,
      occurredOn: r.occurredOn,
      sourceCategory: r.sourceCategory,
      amount: r.amount,
      note: r.note,
      direction: r.direction,
      paymentMethod: r.paymentMethod,
      savingsCorrection: r.savingsCorrection,
      class: r.class,
      duplicate: existing.has(r.fingerprint),
      likelyDuplicate: likely.has(r.fingerprint),
    })),
    notices: [...stored.notices, ...(likely.size > 0 ? [likelyNotice(likely.size)] : [])],
  };
}

/** Upload step: parses and validates the file and saves a 24-hour preview. */
export async function createCsvPreview(
  userId: string,
  text: string,
  now = new Date(),
): Promise<CsvImportPreview> {
  const read = readFinanceClarityCsv(text);
  if (!read.ok) {
    throw new AppError(
      "IMPORT_INVALID_FORMAT",
      read.reason === "UNCLOSED_QUOTE"
        ? `A quoted cell that starts on line ${read.line} is never closed. Export the file again.`
        : "This isn't a Finance Clarity CSV export.",
    );
  }
  const rows: ParsedRow[] = [];
  const invalidRows: InvalidRow[] = [];
  let invalidRowCount = 0;
  for (const record of read.records) {
    const result = parseRow(record, read.version);
    if (result.ok) rows.push(result.row);
    else {
      invalidRowCount += 1;
      invalidRows.push(...result.errors);
    }
  }
  const stored: StoredCsvPreview = {
    kind: "FINANCE_CLARITY_CSV",
    version: read.version,
    rows,
    invalidRows,
    invalidRowCount,
    notices: notesFor(rows),
  };
  const batch = await prisma.importBatch.create({
    data: {
      userId,
      source: "FINANCE_CLARITY_CSV",
      formatVersion: read.version,
      contentHash: contentHash(text),
      status: "PREVIEW",
      preview: stored,
      expiresAt: new Date(now.getTime() + PREVIEW_HOURS * 3_600_000),
      rowCount: rows.length + invalidRowCount,
      invalidCount: invalidRowCount,
    },
  });
  const preview = await buildCsvPreview(userId, batch);
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { newCount: preview.counts.new, duplicateCount: preview.counts.duplicate },
  });
  return preview;
}

export interface ConfirmResult {
  batchId: string;
  status: "APPLIED";
  newCount: number;
  /** Rows not added because they were already in PLOS, the look-alikes included. */
  duplicateCount: number;
  /** Look-alikes left out (0 when the owner chose to include them). */
  likelyDuplicateCount: number;
  totals: ClassTotals;
}

/**
 * Applies a CSV preview in one transaction; anything wrong → nothing written.
 * Rows that look already imported are left out unless `includeLikelyDuplicates`.
 */
export async function confirmCsv(
  userId: string,
  batch: ImportBatch,
  options: ImportConfirmInput = {},
): Promise<ConfirmResult> {
  const stored = readStoredCsv(batch);
  if (stored.invalidRowCount > 0) throw new AppError("IMPORT_INVALID_ROWS");
  const ctx = await mappingContext(userId);
  const classified = classifyRows(stored.rows, { version: stored.version, ...ctx });
  if (classified.some((r) => r.categoryId === null || r.class === null)) {
    throw new AppError("IMPORT_UNMAPPED");
  }
  // FR-FIN-13: the first #biz-<slug> tag that names one of the owner's businesses.
  const businesses = await businessIdsBySlug(userId);
  const businessOf = (note: string | null) =>
    extractBizTags(note)
      .map((slug) => businesses.get(slug))
      .find((id) => id !== undefined) ?? null;

  return prisma.$transaction(
    async (tx) => {
      const { existing, likely } = await findDuplicates(tx, userId, classified);
      const skipped = options.includeLikelyDuplicates ? new Map<string, StoredRow>() : likely;
      const fresh = classified.filter(
        (r) => !existing.has(r.fingerprint) && !skipped.has(r.fingerprint),
      );
      let inserted = 0;
      for (let i = 0; i < fresh.length; i += 1_000) {
        const { count } = await tx.financeTransaction.createMany({
          data: fresh.slice(i, i + 1_000).map((r) => ({
            userId,
            importBatchId: batch.id,
            occurredOn: toDbDate(r.occurredOn),
            direction: r.direction,
            amount: r.amount,
            sourceCategory: r.sourceCategory,
            categoryId: r.categoryId!,
            class: r.class!,
            classSource: r.classSource!,
            paymentMethod: r.paymentMethod,
            savingsCorrection: r.savingsCorrection,
            note: r.note,
            businessId: businessOf(r.note),
            fingerprint: r.fingerprint,
          })),
          // A concurrent import of the same rows can't create duplicates (FR-FIN-05).
          skipDuplicates: true,
        });
        inserted += count;
      }
      const totals = classTotals(fresh);
      // Another import added some of these rows meanwhile: roll back so the counts stay true.
      if (inserted !== fresh.length) throw new AppError("CONFLICT");
      const updated = await tx.importBatch.updateMany({
        where: { id: batch.id, userId, status: "PREVIEW" },
        data: {
          status: "APPLIED",
          preview: Prisma.DbNull,
          appliedAt: new Date(),
          newCount: inserted,
          duplicateCount: classified.length - inserted,
          totals,
        },
      });
      if (updated.count !== 1) throw new AppError("IMPORT_EXPIRED");
      return {
        batchId: batch.id,
        status: "APPLIED" as const,
        newCount: inserted,
        duplicateCount: classified.length - inserted,
        likelyDuplicateCount: skipped.size,
        totals,
      };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/**
 * Takes an applied import back: its transactions are deleted and the batch
 * stays in the history as EXPIRED with the code `UNDONE`, in one transaction.
 * Categories and mappings stay, so importing the file again works as before.
 */
export async function undoCsv(
  userId: string,
  batchId: string,
): Promise<{ batchId: string; removedCount: number }> {
  return prisma.$transaction(
    async (tx) => {
      const claimed = await tx.importBatch.updateMany({
        where: { id: batchId, userId, source: "FINANCE_CLARITY_CSV", status: "APPLIED" },
        data: { status: "EXPIRED", errorCode: UNDONE },
      });
      if (claimed.count !== 1) throw new AppError("CONFLICT", "This import was already undone.");
      const { count } = await tx.financeTransaction.deleteMany({
        where: { userId, importBatchId: batchId },
      });
      return { batchId, removedCount: count };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}
