import { z } from "zod";
import { ApiError, type ApiClient } from "~/lib/api/client";

/**
 * Edits with a version check (API §3.5), for the edit forms and the queue alike.
 * An edit names the version it was made on. When the item has changed since, the
 * server refuses it (409); the item is then read again and each edited field is
 * compared with what the owner saw. Fields nobody else touched are sent once more
 * on the fresh version; one that changed elsewhere is the owner's to decide. Pure.
 */
export interface EditBase {
  /** The item's version; null when the server or the saved copy had none, so nothing is checked. */
  updatedAt: string | null;
  /** The edited fields as they were. */
  fields: Record<string, unknown>;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? // A non-array object: its keys are strings.
      (value as Record<string, unknown>)
    : null;
}

export function updatedAtOf(data: unknown): string | null {
  const updatedAt = asRecord(data)?.updatedAt;
  return typeof updatedAt === "string" ? updatedAt : null;
}

/** Equal once stored: absent is empty, and text is saved trimmed. */
export function sameValue(a: unknown, b: unknown): boolean {
  const stored = (value: unknown) => (typeof value === "string" ? value.trim() : (value ?? null));
  return JSON.stringify(stored(a)) === JSON.stringify(stored(b));
}

const only = (from: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.map((key) => [key, from[key] ?? null]));

/** What an edit was made on: the item as the owner saw it. */
export function editBase(item: object, patch: object): EditBase {
  return { updatedAt: updatedAtOf(item), fields: only(asRecord(item) ?? {}, Object.keys(patch)) };
}

/** Sorts an edit's fields against the item as it is now. */
export function compareEdit(
  patch: Record<string, unknown>,
  base: EditBase,
  current: Record<string, unknown>,
): { send: string[]; clashes: string[] } {
  const send: string[] = [];
  const clashes: string[] = [];
  for (const key of Object.keys(patch)) {
    // Absent, or already saved here or there.
    if (patch[key] === undefined || sameValue(patch[key], current[key])) continue;
    if (sameValue(base.fields[key], current[key])) send.push(key);
    // Sent along but not changed by the owner: the newer value stays.
    else if (!sameValue(patch[key], base.fields[key])) clashes.push(key);
  }
  return { send, clashes };
}

/** A 409 that names a field is a rule about that field (a name already in use), not an old version. */
export const isStale = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status === 409 && !error.fields;

export type EditResult =
  /** `sentOn`: the version it was applied to, or null when it was there already or not checked. */
  | { status: "saved"; data: unknown; sentOn: string | null }
  /** Nothing was saved. `send` are the fields that could be, `clashes` the ones to decide. */
  | {
      status: "clash";
      current: Record<string, unknown>;
      send: string[];
      clashes: string[];
      error: ApiError;
    };

export async function sendEdit({
  patch,
  base,
  send,
  load,
}: {
  patch: Record<string, unknown>;
  base: EditBase;
  /** `again` is true for the second try, which has a different body. */
  send: (body: Record<string, unknown>, again: boolean) => Promise<unknown>;
  load: () => Promise<Record<string, unknown>>;
}): Promise<EditResult> {
  const { updatedAt } = base;
  if (!updatedAt) return { status: "saved", data: await send(patch, false), sentOn: null };
  try {
    const data = await send({ ...patch, expectedUpdatedAt: updatedAt }, false);
    return { status: "saved", data, sentOn: updatedAt };
  } catch (error) {
    if (!isStale(error)) throw error;
    const current = await load();
    const version = updatedAtOf(current);
    // Not about the version: some other rule of this item.
    if (!version || version === updatedAt) throw error;
    const compared = compareEdit(patch, base, current);
    if (compared.clashes.length > 0) return { status: "clash", current, ...compared, error };
    if (compared.send.length === 0) return { status: "saved", data: current, sentOn: null };
    const data = await send({ ...only(patch, compared.send), expectedUpdatedAt: version }, true);
    return { status: "saved", data, sentOn: version };
  }
}

/** Collections whose items have no address of their own to read (API §7): the list is read instead. */
const LISTS: Record<string, string> = {
  "/api/learning": "/api/learning?includeArchived=true",
  "/api/habits": "/api/habits?includeArchived=true",
  "/api/medications": "/api/medications",
  "/api/checkups": "/api/checkups",
  "/api/life-events": "/api/life-events",
};
const itemSchema = z.record(z.string(), z.unknown());

/** The item a PATCH path names, as it is on the server now. */
export async function loadItem(api: ApiClient, path: string): Promise<Record<string, unknown>> {
  const slash = path.lastIndexOf("/");
  const list = LISTS[path.slice(0, slash)];
  if (!list) return (await api.request(path, { schema: itemSchema })).data;
  const { data } = await api.request(list, { schema: z.array(itemSchema) });
  const item = data.find((row) => row.id === path.slice(slash + 1));
  if (!item) throw new ApiError("NOT_FOUND", "This was deleted somewhere else.", 404);
  return item;
}
