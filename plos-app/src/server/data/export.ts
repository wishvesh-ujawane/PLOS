import "server-only";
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
        tables[spec.table] = await delegate(tx, spec.model).findMany({
          where: { userId },
          orderBy: { id: "asc" },
        });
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
