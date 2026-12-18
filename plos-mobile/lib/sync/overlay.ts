import type { QueuedChange } from "./outbox";

/**
 * Waiting edits laid over a saved list or item (ARCHITECTURE §19.5), for the
 * modules whose offline changes are "edit this item" (goals, projects,
 * people, learning items, businesses). Pure.
 */
export interface EditRule<T> {
  /** The queued action that edits an item. */
  action: string;
  /** The item's path; the first capture group is its id. */
  path: RegExp;
  /** The fields an edit sets, read from its body; null when it can't be read. */
  patch: (body: unknown) => Partial<T> | null;
}

function editsFor<T>(
  change: QueuedChange,
  rule: EditRule<T>,
): { id: string; patch: Partial<T> } | null {
  if (change.action !== rule.action) return null;
  const id = rule.path.exec(change.path)?.[1];
  const patch = id ? rule.patch(change.body) : null;
  return id && patch ? { id, patch } : null;
}

export function withWaitingEdits<T extends { id: string }>(
  items: readonly T[],
  waiting: readonly QueuedChange[],
  rule: EditRule<T>,
): (T & { waiting: boolean })[] {
  let rows = items.map((item) => ({ ...item, waiting: false }));
  for (const change of waiting) {
    const edit = editsFor(change, rule);
    if (!edit) continue;
    rows = rows.map((row) => (row.id === edit.id ? { ...row, ...edit.patch, waiting: true } : row));
  }
  return rows;
}

export function withWaitingEdit<T extends { id: string }>(
  item: T | null | undefined,
  waiting: readonly QueuedChange[],
  rule: EditRule<T>,
): (T & { waiting: boolean }) | null {
  return item ? (withWaitingEdits([item], waiting, rule)[0] ?? null) : null;
}

/** Only the keys an edit body sets, so unset fields don't overwrite saved ones. */
export function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
