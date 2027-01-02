import "server-only";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPORT_FORMAT, EXPORT_SCHEMA_VERSION, EXPORT_TABLES, SETTINGS_FIELDS } from "./tables";

/**
 * Data export (PRD FR-DAT-01, API §7.18, DATABASE §15.2): every exported
 * table for this owner plus their settings, read in one repeatable-read
 * transaction so the file is a consistent snapshot. No Secret columns: the
 * tables holding them aren't exported, and `users` gives only settings.
 */
export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  schemaVersion: string;
  exportedAt: string;
  settings: Record<string, unknown>;
  tables: Record<string, Array<Record<string, unknown>>>;
}

/** A larger export is sent as gzip: a JSON file has to fit the 4 MB upload to be restored. */
export const GZIP_FROM_BYTES = 3 * 1024 * 1024;
const zip = promisify(gzip);

export interface ExportDownload {
  body: Uint8Array<ArrayBuffer>;
  contentType: string;
  extension: "json" | "json.gz";
}

/** The export as a file to download: plain JSON while it's small, else gzip. */
export async function exportDownload(
  file: ExportFile,
  gzipFrom = GZIP_FROM_BYTES,
): Promise<ExportDownload> {
  const json = new TextEncoder().encode(JSON.stringify(file));
  if (json.byteLength < gzipFrom) {
    return { body: json, contentType: "application/json; charset=utf-8", extension: "json" };
  }
  return {
    body: new Uint8Array(await zip(json)),
    contentType: "application/gzip",
    extension: "json.gz",
  };
}

/** The shape every Prisma model delegate shares; the table list is checked against the schema by a test. */
export interface Delegate {
  findMany(args: {
    where: { userId: string };
    orderBy?: { id: "asc" };
  }): Promise<Array<Record<string, unknown>>>;
  createMany(args: { data: Array<Record<string, unknown>> }): Promise<{ count: number }>;
  deleteMany(args: { where: { userId: string } }): Promise<{ count: number }>;
}

export function delegate(db: Prisma.TransactionClient | typeof prisma, model: string): Delegate {
  return (db as unknown as Record<string, Delegate>)[model]!;
}

const settingsSelect = Object.fromEntries(SETTINGS_FIELDS.map((f) => [f, true])) as Record<
  (typeof SETTINGS_FIELDS)[number],
  true
>;

export async function exportData(userId: string, now = new Date()): Promise<ExportFile> {
  return prisma.$transaction(
    async (tx) => {
      const settings = await tx.user.findUnique({ where: { id: userId }, select: settingsSelect });
      if (!settings) throw new AppError("NOT_FOUND");
      const tables: ExportFile["tables"] = {};
      for (const spec of EXPORT_TABLES) {
        const rows = await delegate(tx, spec.model).findMany({
          where: { userId },
          orderBy: { id: "asc" },
        });
        tables[spec.table] = spec.exported ? rows.map(spec.exported) : rows;
      }
      return {
        format: EXPORT_FORMAT,
        schemaVersion: EXPORT_SCHEMA_VERSION,
        exportedAt: now.toISOString(),
        settings,
        tables,
      };
    },
    { isolationLevel: "RepeatableRead", timeout: 60_000, maxWait: 10_000 },
  );
}
