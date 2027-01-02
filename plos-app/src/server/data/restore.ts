import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { lockFiles } from "@/server/attachments/service";
import { delegate } from "./export";
import {
  checkReferences,
  dropForeignPictures,
  dropOrphanLinks,
  exportText,
  fillScheduleFrom,
  invalidFile,
  ownFileRows,
  parseExport,
} from "./restore-file";
import { EXPORT_TABLES, SETTINGS_FIELDS, type TableSpec } from "./tables";

/**
 * Restore from an export (PRD FR-DAT-02, API §7.18): replaces all of this
 * owner's data in one transaction, so either everything is restored or
 * nothing changes. Before writing, every reference in the file must point at
 * a row in the same file: a file can't link to anything outside it. The
 * owner's other sessions are signed out. The file may be gzip or plain JSON.
 */
export const RESTORE_CONFIRMATION = "RESTORE";

function prepare(spec: TableSpec, row: Record<string, unknown>, userId: string) {
  const out: Record<string, unknown> = { ...row, userId };
  for (const field of spec.json ?? []) {
    if (out[field] === null) out[field] = Prisma.DbNull;
  }
  return out;
}

export async function restoreData(
  userId: string,
  currentSessionId: string,
  bytes: Uint8Array,
  confirmation: string | undefined,
): Promise<{ restoredCounts: Record<string, number>; picturesLeftOut: number }> {
  if (confirmation !== RESTORE_CONFIRMATION) {
    throw new AppError("VALIDATION_FAILED", "Type RESTORE to confirm.", {
      fields: { confirmation: "Type RESTORE to confirm." },
    });
  }
  const file = parseExport(await exportText(bytes));
  checkReferences(file.tables);
  dropOrphanLinks(file.tables);
  const picturesLeftOut = dropForeignPictures(file.tables.visions!, userId);
  file.tables.attachments = ownFileRows(file.tables.attachments!, userId);
  fillScheduleFrom(file.tables.medications!);
  const settings = Object.fromEntries(
    SETTINGS_FIELDS.filter((f) => f in file.settings).map((f) => [f, file.settings[f]]),
  );

  try {
    return await prisma.$transaction(
      async (tx) => {
        // In the same order as deleting or converting an item, so they wait for each other.
        await lockFiles(tx, userId);
        for (const spec of [...EXPORT_TABLES].reverse()) {
          await delegate(tx, spec.model).deleteMany({ where: { userId } });
        }
        const restoredCounts: Record<string, number> = {};
        const northStars: Array<{ id: string; kpiId: string }> = [];
        for (const spec of EXPORT_TABLES) {
          const rows = file.tables[spec.table]!.map((row) => prepare(spec, row, userId));
          if (spec.table === "businesses") {
            for (const row of rows) {
              if (typeof row.northStarKpiId === "string") {
                northStars.push({ id: row.id as string, kpiId: row.northStarKpiId });
              }
              row.northStarKpiId = null;
            }
          }
          restoredCounts[spec.table] =
            rows.length > 0 ? (await delegate(tx, spec.model).createMany({ data: rows })).count : 0;
        }
        for (const n of northStars) {
          await tx.business.update({ where: { id: n.id }, data: { northStarKpiId: n.kpiId } });
        }
        await tx.user.update({ where: { id: userId }, data: settings });
        await tx.session.deleteMany({ where: { userId, id: { not: currentSessionId } } });
        return { restoredCounts, picturesLeftOut };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      err instanceof Prisma.PrismaClientKnownRequestError ||
      err instanceof Prisma.PrismaClientValidationError
    ) {
      throw invalidFile("some of its rows don't fit. Nothing was changed.");
    }
    throw err;
  }
}
