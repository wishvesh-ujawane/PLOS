"use client";

import * as React from "react";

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
