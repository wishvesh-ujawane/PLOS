"use client";

import * as React from "react";
import { ApiError, apiFetch } from "@/lib/query";
import { changedFields, isEmpty } from "./changed-fields";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Equal to a reader: the server trims text, so spaces at the ends don't count. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.trim() === b.trim();
  return same(a, b);
}

/**
 * `base` is the saved value of each field: for one being edited, the value the edit
 * started from. A clashing field was also changed somewhere else; its `base` is that
 * other version, and it must not be saved until the owner chooses.
 */
export interface SyncState<T extends object> {
  form: T;
  base: T;
  /** The last server data taken in. */
  seen: T;
  /** Values this form sent, so its own save coming back isn't taken for someone else's. */
  sent: Partial<T>;
  clashes: ReadonlyArray<keyof T>;
}

export const startSync = <T extends object>(server: T): SyncState<T> => ({
  form: server,
  base: server,
  seen: server,
  sent: {},
  clashes: [],
});

/** New server data: untouched fields follow it, edited ones keep the text and may clash. Pure. */
export function receive<T extends object>(state: SyncState<T>, next: T): SyncState<T> {
  const form = { ...next };
  const clashes: Array<keyof T> = [];
  for (const key of Object.keys(next) as Array<keyof T>) {
    if (!(key in state.form) || same(state.form[key], state.base[key])) continue;
    form[key] = state.form[key];
    if (sameValue(next[key], state.form[key])) continue;
    const own = key in state.sent && sameValue(next[key], state.sent[key]);
    const moved = !sameValue(next[key], state.base[key]) && !own;
    if (moved || state.clashes.includes(key)) clashes.push(key);
  }
  return { ...state, form, base: next, seen: next, clashes };
}

/** Typing. A clash ends when the text matches the other version. Pure. */
export function edit<T extends object>(state: SyncState<T>, patch: Partial<T>): SyncState<T> {
  const form = { ...state.form, ...patch };
  return { ...state, form, clashes: state.clashes.filter((k) => !same(form[k], state.base[k])) };
}

/** The owner's choice for a clashing field. Pure. */
export function resolve<T extends object>(
  state: SyncState<T>,
  key: keyof T,
  keep: "mine" | "other",
): SyncState<T> {
  return {
    ...state,
    form: keep === "other" ? { ...state.form, [key]: state.base[key] } : state.form,
    clashes: state.clashes.filter((k) => k !== key),
  };
}

/** Fields that were saved: they're what later edits start from. Pure. */
export function commit<T extends object>(state: SyncState<T>, saved: Partial<T>): SyncState<T> {
  return {
    ...state,
    base: { ...state.base, ...saved },
    clashes: state.clashes.filter((k) => !(k in saved)),
  };
}

/**
 * A form that stays open while its data refreshes (window focus, a change on the
 * phone, an AI update). Call `sending` with the values before a save and `committed`
 * after it; don't save the fields in `clashes` (show a `ClashNotice` for each).
 */
export function useSyncedForm<T extends object>(server: T) {
  const [state, setState] = React.useState(() => startSync(server));
  let current = state;
  if (!same(server, state.seen)) {
    current = receive(state, server);
    setState(current);
  }
  return {
    /** For `saveEdit`. */
    state: current,
    form: current.form,
    base: current.base,
    clashes: current.clashes,
    dirty: !same(current.form, current.base),
    patch: (p: Partial<T>) => setState((s) => edit(s, p)),
    choose: (key: keyof T, keep: "mine" | "other") => setState((s) => resolve(s, key, keep)),
    sending: (p: Partial<T>) => setState((s) => ({ ...s, sent: { ...s.sent, ...p } })),
    committed: (p: Partial<T>) => setState((s) => commit(s, p)),
  };
}

/** A row that can be edited. `updatedAt` is missing only in data saved by an older version. */
export interface Versioned {
  updatedAt?: string;
}

/** How one kind of item is edited: shared by every edit dialog and sheet. */
export interface EditRules<T extends object, R extends Versioned> {
  /** The PATCH endpoint. */
  url: string;
  toForm: (record: R) => T;
  toBody: (form: T, record: R) => object;
  /** The item as it is on the server now; undefined when it's gone. */
  load: () => Promise<R | undefined>;
  /** When it's aborted, nothing more is sent. */
  limit: AbortSignal;
}

/** `load` for items that only have a list endpoint. */
export async function loadFromList<R extends { id: string }>(
  listUrl: string,
  id: string,
): Promise<R | undefined> {
  return (await apiFetch<R[]>(listUrl)).find((row) => row.id === id);
}

/** A 409 that names a field is another clash (a name already in use), not an old version. */
const isStale = (err: unknown) => err instanceof ApiError && err.status === 409 && !err.fields;

/**
 * Saves an edit with a version check (API §3.5): sends only the changed fields with
 * the `updatedAt` they started from. `record` is the row `state.base` came from. When
 * it changed elsewhere, the newest version is loaded: if none of the fields edited here
 * changed there, the edit is sent once more on top of it. Otherwise nothing is saved
 * and that newest version is returned, for the owner to choose. Fields already waiting
 * for a choice are left out. Resolves to null once saved.
 */
export async function saveEdit<T extends object, R extends Versioned>(
  state: SyncState<T>,
  record: R,
  { url, toForm, toBody, load, limit }: EditRules<T, R>,
): Promise<R | null> {
  let current = state;
  let from = record;
  for (let retried = false; ; retried = true) {
    const form = { ...current.form };
    for (const key of current.clashes) form[key] = current.base[key];
    const changes = changedFields(toBody(form, from), toBody(current.base, from));
    if (isEmpty(changes)) return null;
    try {
      await apiFetch(url, {
        method: "PATCH",
        body: from.updatedAt ? { ...changes, expectedUpdatedAt: from.updatedAt } : changes,
        signal: limit,
      });
      return null;
    } catch (err) {
      if (retried || !isStale(err)) throw err;
      const latest = await load();
      if (!latest) throw err;
      const waiting = current.clashes;
      current = receive(current, toForm(latest));
      from = latest;
      if (current.clashes.some((key) => !waiting.includes(key))) return latest;
    }
  }
}

/** One opening of an edit dialog. */
export interface Editing<T extends object, R extends Versioned> {
  /** Identifies the opening. */
  opening: object;
  /** The row `sync.base` came from; null when creating. */
  record: R | null;
  sync: SyncState<T>;
  /** How many saves were held back by a choice still to make; `ClashNotices` takes the focus. */
  held: number;
}

export const startEditing = <T extends object, R extends Versioned>(
  record: R | null,
  toForm: (record: R | null) => T,
): Editing<T, R> => ({ opening: {}, record, sync: startSync(toForm(record)), held: 0 });

/**
 * Saves the edit of one opening. False when nothing was saved because the owner has to
 * choose between two versions. `update` changes the state on screen, which can belong to a
 * later opening by the time the server answers: that one is never touched. `extra` is kept
 * in the form whatever happens to the save.
 */
export async function saveEditing<T extends object, R extends Versioned>(
  editing: Editing<T, R>,
  update: (change: (now: Editing<T, R>) => Editing<T, R>) => void,
  rules: EditRules<T, R>,
  extra: Partial<T> = {},
): Promise<boolean> {
  const { opening, record } = editing;
  if (!record) throw new Error("saveEditing: needs an item to edit");
  const change = (next: (now: Editing<T, R>) => Editing<T, R>) =>
    update((now) => (now.opening === opening ? next(now) : now));
  change((now) => ({ ...now, sync: edit(now.sync, extra) }));
  const sync = edit(editing.sync, extra);
  if (sync.clashes.length > 0) {
    change((now) => ({ ...now, held: now.held + 1 }));
    return false;
  }
  const latest = await saveEdit(sync, record, rules);
  if (!latest) return true;
  if (rules.limit.aborted) return false;
  change((now) => ({
    ...now,
    record: latest,
    sync: receive(now.sync, rules.toForm(latest)),
    held: now.held + 1,
  }));
  return false;
}

/**
 * The form of a dialog that creates (`record` is null) or edits an item. It starts
 * from the item each time it opens and is left alone while data refreshes behind it,
 * so the version it checks against is the one it was filled from. Save through
 * `useDialogSave`, and render `ClashNotices` with the result.
 */
export function useEditForm<T extends object, R extends Versioned>(
  open: boolean,
  record: R | null | undefined,
  toForm: (record: R | null) => T,
) {
  const [editing, setEditing] = React.useState(() => startEditing(record ?? null, toForm));
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setEditing(startEditing(record ?? null, toForm));
  }
  const { form, base, clashes } = editing.sync;
  const setSync = (next: (s: SyncState<T>) => SyncState<T>) =>
    setEditing((now) => (now.opening === editing.opening ? { ...now, sync: next(now.sync) } : now));
  return {
    form,
    base,
    clashes,
    held: editing.held,
    dirty: !same(form, base),
    patch: (p: Partial<T>) => setSync((s) => edit(s, p)),
    choose: (key: keyof T, keep: "mine" | "other") => setSync((s) => resolve(s, key, keep)),
    save: (rules: Omit<EditRules<T, R>, "toForm">, extra?: Partial<T>) =>
      saveEditing(editing, setEditing, { ...rules, toForm }, extra),
  };
}
