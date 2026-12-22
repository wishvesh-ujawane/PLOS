import { apiFetch } from "@/lib/query";

/**
 * The fields of `next` that differ from what the form started with. An edit sends
 * only these (absent = unchanged), so a form left open never puts old values back
 * over changes made on another device. Pure.
 */
export function changedFields<T extends object>(next: T, start: object): Partial<T> {
  const before = start as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]),
    ),
  ) as Partial<T>;
}

export const isEmpty = (changes: object) => Object.keys(changes).length === 0;

/** Saves an edit form: PATCHes the changed fields, or nothing when none changed. */
export async function patchChanged(url: string, next: object, start: object): Promise<void> {
  const body = changedFields(next, start);
  if (!isEmpty(body)) await apiFetch(url, { method: "PATCH", body });
}
