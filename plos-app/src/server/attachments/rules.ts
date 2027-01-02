import { MAX_FILES_PER_ITEM, MAX_TOTAL_FILE_BYTES } from "@/lib/validations/attachment";

/** Rules for stored files (PRD FR-ATT-01..04). Pure; unit-tested. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const filesFolder = (userId: string) => `${userId}/files`;

/**
 * Exactly `<userId>/files/<uuid>`, as signing makes it. A prefix check isn't enough:
 * `..` in a path would be resolved into another owner's folder by the request to Storage.
 */
export function isOwnFilePath(userId: string, path: string): boolean {
  const prefix = `${filesFolder(userId)}/`;
  return path.startsWith(prefix) && UUID.test(path.slice(prefix.length));
}

/** Why one more file can't be added, or null when it can. */
export function limitProblem(
  filesOnItem: number,
  totalBytes: number,
  newBytes: number,
): string | null {
  if (filesOnItem >= MAX_FILES_PER_ITEM) {
    return `An item can hold ${MAX_FILES_PER_ITEM} files. Remove one first.`;
  }
  if (totalBytes + newBytes > MAX_TOTAL_FILE_BYTES) {
    return "Your files would go over the 500 MB limit. Remove some first.";
  }
  return null;
}

/** A newer upload may still be about to be attached. */
export const UNUSED_AFTER_MS = 24 * 60 * 60 * 1000;

/** The paths in the owner's files folder that are old enough to be removed if no record has them. */
export function oldUploads(
  userId: string,
  files: ReadonlyArray<{ path: string; changedAt: number | null }>,
  now: Date,
): string[] {
  return files
    .filter(
      (f) =>
        f.path.startsWith(`${filesFolder(userId)}/`) &&
        f.changedAt !== null &&
        now.getTime() - f.changedAt > UNUSED_AFTER_MS,
    )
    .map((f) => f.path);
}
