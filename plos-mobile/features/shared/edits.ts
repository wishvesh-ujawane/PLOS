/**
 * What the owner changed in a form (ARCHITECTURE §19.5). A form keeps only the
 * fields that were touched and lays them over the saved values, so:
 * - fresh data reaches every untouched field, and touched ones stay;
 * - only touched fields are sent, so a save never puts an older value back.
 * Pure.
 */
export type Edits<F extends object> = Partial<F>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The edits without fields that match the saved value again (the same object when nothing matches). */
export function openEdits<F extends object>(saved: F, edits: Edits<F>): Edits<F> {
  const keys = changedKeys(edits);
  if (!keys.some((key) => same(edits[key], saved[key]))) return edits;
  const open: Edits<F> = {};
  for (const key of keys) if (!same(edits[key], saved[key])) open[key] = edits[key];
  return open;
}

export function changedKeys<F extends object>(edits: Edits<F>): (keyof F)[] {
  // An edits object only ever holds the form's own keys.
  return Object.keys(edits) as (keyof F)[];
}

/** Only these fields of an object, e.g. the changed part of a request body. */
export function pick<T extends object>(from: T, keys: readonly (keyof T)[]): Partial<T> {
  const picked: Partial<T> = {};
  for (const key of keys) if (key in from) picked[key] = from[key];
  return picked;
}

/** The edits, with the saved value each one started from. */
export interface Draft<F extends object> {
  edits: Edits<F>;
  startedFrom: Partial<F>;
}

/** The owner changed fields. A field not being edited yet starts from the saved value now. */
export function withChange<F extends object>(
  draft: Draft<F>,
  saved: F,
  change: Edits<F>,
): Draft<F> {
  const open = openEdits(saved, draft.edits);
  const startedFrom = { ...draft.startedFrom };
  for (const key of changedKeys(change)) if (!(key in open)) startedFrom[key] = saved[key];
  return { edits: { ...open, ...change }, startedFrom };
}

/** Text is stored trimmed, so spaces around it aren't a difference. */
const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : value);

/**
 * Edited fields whose saved value has changed since the edit began, to something
 * other than what was typed. Saving one would replace a newer value unseen, so
 * the owner picks first: `keepMine` or `withoutEdit`.
 */
export function changedElsewhere<F extends object>(saved: F, draft: Draft<F>): (keyof F)[] {
  return changedKeys(openEdits(saved, draft.edits)).filter(
    (key) =>
      !same(draft.startedFrom[key], saved[key]) &&
      !same(trimmed(draft.edits[key]), trimmed(saved[key])),
  );
}

/** The owner has seen the latest saved value and keeps their own. */
export function keepMine<F extends object>(draft: Draft<F>, saved: F, key: keyof F): Draft<F> {
  return { ...draft, startedFrom: { ...draft.startedFrom, [key]: saved[key] } };
}

/** Lets go of an edit, so the field shows the saved value. */
export function withoutEdit<F extends object>(draft: Draft<F>, key: keyof F): Draft<F> {
  const edits = { ...draft.edits };
  delete edits[key];
  return { ...draft, edits };
}

/**
 * After a save of `keys`: they take the value as stored (trimmed, say), so they
 * match the saved copy when it arrives. A field typed in since then is kept, and
 * goes on from what was just saved.
 */
export function afterSave<F extends object>(
  draft: Draft<F>,
  sent: F,
  stored: F,
  keys: readonly (keyof F)[] = changedKeys(draft.edits),
): Draft<F> {
  const edits = { ...draft.edits };
  const startedFrom = { ...draft.startedFrom };
  for (const key of keys) {
    if (!(key in edits)) continue;
    if (same(edits[key], sent[key])) edits[key] = stored[key];
    startedFrom[key] = stored[key];
  }
  return { edits, startedFrom };
}
