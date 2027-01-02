import "server-only";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { isLinkType } from "@/lib/validations/link";
import { isOwnFilePath } from "@/server/attachments/rules";
import { EXPORTED_IN } from "@/server/links/rules";
import { EXPORT_FORMAT, EXPORT_TABLES, RESTORABLE_VERSIONS } from "./tables";

/**
 * Reading an export file for a restore (PRD FR-DAT-02): unpacking, checking
 * its shape and version, and making its rows fit this version and this owner.
 * No database access; ./restore.ts does the writing.
 */

/** The upload as sent. Vercel refuses request bodies over about 4.5 MB. */
export const RESTORE_MAX_BYTES = 4 * 1024 * 1024;
/** The JSON inside, enforced while unpacking so a tiny file can't fill the memory. */
export const RESTORE_MAX_JSON_BYTES = 40 * 1024 * 1024;

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

const fileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  schemaVersion: z.string().max(100),
  exportedAt: z.string(),
  settings: z.record(z.string(), z.unknown()),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});
export type RestoreFile = z.infer<typeof fileSchema>;

export function invalidFile(problem: string): AppError {
  return new AppError("IMPORT_INVALID_FORMAT", `This file can't be restored: ${problem}`);
}

const unzip = promisify(gunzip);
const isGzip = (bytes: Uint8Array) => bytes[0] === 0x1f && bytes[1] === 0x8b;

/** The file's text, unpacked when it's gzip (told by its first bytes, not its name). */
export async function exportText(
  bytes: Uint8Array,
  maxJsonBytes = RESTORE_MAX_JSON_BYTES,
): Promise<string> {
  let raw = bytes;
  if (isGzip(bytes)) {
    try {
      raw = await unzip(bytes, { maxOutputLength: maxJsonBytes });
    } catch (err) {
      if (err instanceof RangeError) {
        throw new AppError("PAYLOAD_TOO_LARGE", "This backup is too large to restore here.");
      }
      throw invalidFile("it's damaged and can't be unpacked.");
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    throw invalidFile("it isn't a PLOS export.");
  }
}

export function parseExport(text: string): RestoreFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalidFile("it isn't valid JSON.");
  }
  const parsed = fileSchema.safeParse(json);
  if (!parsed.success) throw invalidFile("it isn't a PLOS export.");
  const { schemaVersion, tables } = parsed.data;
  if (!RESTORABLE_VERSIONS.includes(schemaVersion)) {
    throw invalidFile("it was made by a version of PLOS this one can't read.");
  }
  // Only a table added after the file was made may be missing; any other gap means lost data.
  const complete: Tables = { ...tables };
  for (const { table, since } of EXPORT_TABLES) {
    if (!(table in complete) && since && since > schemaVersion) complete[table] = [];
  }
  const known = new Set(EXPORT_TABLES.map((t) => t.table));
  const names = Object.keys(complete);
  if (names.some((n) => !known.has(n)) || names.length !== known.size) {
    throw invalidFile("its tables don't match this version of PLOS.");
  }
  return { ...parsed.data, tables: complete };
}

/** Every row has an id, and every reference points at a row in the file. */
export function checkReferences(tables: Tables): void {
  const ids = new Map<string, Set<string>>();
  for (const spec of EXPORT_TABLES) {
    const set = new Set<string>();
    for (const row of tables[spec.table]!) {
      if (typeof row.id !== "string" || row.id === "") throw invalidFile("a row has no id.");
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
          throw invalidFile("a row points at something that isn't in the file.");
        }
      }
    }
  }
}

/**
 * Vision pictures live in Storage under their owner's id, so a file restored
 * into another account can't show them (and the database refuses the path):
 * those visions keep everything but the picture. Returns how many were left out.
 */
export function dropForeignPictures(visions: Row[], userId: string): number {
  let leftOut = 0;
  for (const row of visions) {
    const path = row.imagePath;
    if (typeof path !== "string") continue;
    // `..` would be resolved into another owner's folder by the request to Storage.
    if (path.startsWith(`${userId}/vision/`) && !path.includes("..")) continue;
    row.imagePath = null;
    leftOut += 1;
  }
  return leftOut;
}

/**
 * A restored file record is kept only when its file is in this owner's own folder, as
 * for vision pictures: a record without its file is of no use.
 */
export function ownFileRows(attachments: Row[], userId: string): Row[] {
  return attachments.filter(
    (row) => typeof row.path === "string" && isOwnFilePath(userId, row.path),
  );
}

/**
 * Links have no foreign keys, so one whose record isn't in the file is left out rather
 * than refused (PRD FR-LNK-03).
 */
export function dropOrphanLinks(tables: Tables): void {
  const ids = new Map<string, Set<unknown>>();
  const idsOf = (table: string) => {
    const known = ids.get(table) ?? new Set(tables[table]!.map((row) => row.id));
    ids.set(table, known);
    return known;
  };
  const restored = (type: unknown, id: unknown) => {
    if (typeof type !== "string" || !isLinkType(type)) return false;
    const table = EXPORTED_IN[type];
    // A journal day needs no row to be there.
    return table === null ? typeof id === "string" && isIsoDate(id) : idsOf(table).has(id);
  };
  tables.links = tables.links!.filter(
    (link) => restored(link.fromType, link.fromId) && restored(link.toType, link.toId),
  );
}

/**
 * Older exports have no `scheduleFrom`. As the migration did, a medicine
 * counts from the day it was added, not from the moment of the restore.
 */
export function fillScheduleFrom(medications: Row[]): void {
  for (const row of medications) row.scheduleFrom ??= row.createdAt;
}
