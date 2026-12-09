import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { delegate } from "./export";
import {
  EXPORT_FORMAT,
  EXPORT_SCHEMA_VERSION,
  EXPORT_TABLES,
  SETTINGS_FIELDS,
  type TableSpec,
} from "./tables";

/**
 * Restore from an export (PRD FR-DAT-02, API §7.18): replaces all of this
 * owner's data in one transaction, so either everything is restored or
 * nothing changes. Before writing, every reference in the file must point at
 * a row in the same file: a file can't link to anything outside it. The
 * owner's other sessions are signed out.
 */
export const RESTORE_MAX_BYTES = 4 * 1024 * 1024;
export const RESTORE_CONFIRMATION = "RESTORE";

const fileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  schemaVersion: z.string().max(100),
  exportedAt: z.string(),
  settings: z.record(z.string(), z.unknown()),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});
type Tables = Record<string, Array<Record<string, unknown>>>;

function invalid(problem: string): AppError {
  return new AppError("IMPORT_INVALID_FORMAT", `This file can't be restored: ${problem}`);
}

function parse(text: string): z.infer<typeof fileSchema> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalid("it isn't valid JSON.");
  }
  const parsed = fileSchema.safeParse(json);
  if (!parsed.success) throw invalid("it isn't a PLOS export.");
  if (parsed.data.schemaVersion !== EXPORT_SCHEMA_VERSION) {
    throw invalid("it was made by a different version of PLOS. Export again from this version.");
  }
  const known = new Set(EXPORT_TABLES.map((t) => t.table));
  const names = Object.keys(parsed.data.tables);
  if (names.some((n) => !known.has(n)) || names.length !== known.size) {
    throw invalid("its tables don't match this version of PLOS.");
  }
  return parsed.data;
}

/** Every row has an id, and every reference points at a row in the file. */
function checkReferences(tables: Tables): void {
  const ids = new Map<string, Set<string>>();
  for (const spec of EXPORT_TABLES) {
    const set = new Set<string>();
    for (const row of tables[spec.table]!) {
      if (typeof row.id !== "string" || row.id === "") throw invalid("a row has no id.");
      set.add(row.id);
    }
    ids.set(spec.table, set);
  }
  for (const spec of EXPORT_TABLES) {
    for (const [field, target] of Object.entries(spec.refs ?? {})) {
      for (const row of tables[spec.table]!) {
        const value = row[field];
        if (value === null || value === undefined) continue;
        if (typeof value !== "string" || !ids.get(target)!.has(value)) {
          throw invalid("a row points at something that isn't in the file.");
        }
      }
    }
  }
}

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
  text: string,
  confirmation: string | undefined,
): Promise<{ restoredCounts: Record<string, number> }> {
  if (confirmation !== RESTORE_CONFIRMATION) {
    throw new AppError("VALIDATION_FAILED", "Type RESTORE to confirm.", {
      fields: { confirmation: "Type RESTORE to confirm." },
    });
  }
  const file = parse(text);
  checkReferences(file.tables);
  const settings = Object.fromEntries(
    SETTINGS_FIELDS.filter((f) => f in file.settings).map((f) => [f, file.settings[f]]),
  );

  try {
    return await prisma.$transaction(
      async (tx) => {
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
        return { restoredCounts };
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      err instanceof Prisma.PrismaClientKnownRequestError ||
      err instanceof Prisma.PrismaClientValidationError
    ) {
      throw invalid("some of its rows don't fit. Nothing was changed.");
    }
    throw err;
  }
}
