import { AppError } from "@/lib/errors";

/**
 * Version check of an edit (API §3.5). The version is part of the UPDATE's own
 * `where`, so two devices can't both pass it: spread `atVersion` into the `where`
 * of an `updateMany`, then give its count to `assertSaved`.
 */
export const atVersion = (expectedUpdatedAt: string | undefined): { updatedAt?: Date } =>
  expectedUpdatedAt ? { updatedAt: new Date(expectedUpdatedAt) } : {};

/** `what` names the item in the message, e.g. "task". */
export function assertSaved(
  count: number,
  expectedUpdatedAt: string | undefined,
  what: string,
): void {
  if (count > 0) return;
  if (expectedUpdatedAt) {
    throw new AppError(
      "CONFLICT",
      `This ${what} was changed somewhere else since you opened it. Nothing was saved.`,
    );
  }
  throw new AppError("NOT_FOUND", `This ${what} doesn't exist.`);
}
