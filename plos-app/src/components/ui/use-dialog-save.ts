"use client";

import * as React from "react";
import { ApiError, newIdempotencyKey } from "@/lib/query";
import { notify } from "./toast";

/** A save that takes longer is given up, so the form can be used again. */
const SAVE_LIMIT_MS = 30_000;
/** How long a finished save waits for the lists behind it. */
const REFRESH_LIMIT_MS = 5_000;

export type FieldErrors = Record<string, string>;

function errorsOf(err: unknown, otherwise: string): FieldErrors {
  return err instanceof ApiError ? (err.fields ?? { _root: err.message }) : { _root: otherwise };
}

function within<T>(work: Promise<T>, limit: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    limit.addEventListener("abort", () => reject(limit.reason as Error), { once: true });
    work.then(resolve, reject);
  });
}

/**
 * One idempotency key per version of the details (API §3.6). Sending the same details again
 * after a lost answer re-uses the key, so nothing is added twice; the server refuses a used
 * key with other details, so changed ones get their own.
 */
export function idempotencyKeys(create: () => string = newIdempotencyKey) {
  let last: { body: string; key: string } | null = null;
  return (body: unknown): string => {
    const text = JSON.stringify(body) ?? "";
    if (last?.body !== text) last = { body: text, key: create() };
    return last.key;
  };
}

export interface SaveJob<R> {
  /** Sends the save; stops at `limit`. `false`: nothing was saved, a version has to be chosen first. */
  request: (limit: AbortSignal) => Promise<R | false>;
  /** Whether the form that started this save is still the one on screen. */
  isCurrent: () => boolean;
  refresh: () => Promise<unknown>;
  tell: (message: string) => void;
  /** The item in words, for a message that arrives when its form is gone. */
  name: string;
  /** Confirms the save on its own form. */
  message?: string;
  onSaved?: (result: R) => void;
  onFailed: (errors: FieldErrors) => void;
  /** For an error without a message of its own. */
  otherwise?: string;
  limitMs?: number;
}

/**
 * Runs one save and always settles. Only the form that started it is told or closed; when
 * another one is on screen by then, the lists still refresh and a toast says how it ended.
 */
export async function runSave<R>(job: SaveJob<R>): Promise<"saved" | "held" | "failed"> {
  const limit = AbortSignal.timeout(job.limitMs ?? SAVE_LIMIT_MS);
  let result: R | false;
  try {
    result = await within(job.request(limit), limit);
  } catch (err) {
    // The answer can get lost after the change was saved: show what is really there.
    void job.refresh();
    if (!job.isCurrent()) job.tell(`Couldn't save '${job.name}'. Open it and try again.`);
    else if (limit.aborted) {
      job.onFailed({
        _root: "PLOS didn't answer in time. What you entered is still here. Try again.",
      });
    } else {
      job.onFailed(
        errorsOf(err, job.otherwise ?? "Couldn't save. Check your connection and try again."),
      );
    }
    return "failed";
  }
  if (result === false) {
    void job.refresh();
    if (!job.isCurrent()) {
      job.tell(`'${job.name}' wasn't saved: it was changed somewhere else. Open it to try again.`);
    }
    return "held";
  }
  await Promise.race([
    job.refresh(),
    new Promise((resolve) => setTimeout(resolve, REFRESH_LIMIT_MS)),
  ]);
  if (!job.isCurrent()) job.tell(`Saved '${job.name}'`);
  else {
    if (job.message) job.tell(job.message);
    job.onSaved?.(result);
  }
  return "saved";
}

/**
 * Saving a dialog's form: errors, the pending state (pass `saving` to the dialog's `busy`)
 * and the idempotency key (`keyFor` the body that is sent). A result that arrives after the dialog was closed or
 * opened for something else never touches what is on screen now.
 */
export function useDialogSave({
  open,
  onClose,
  refresh,
}: {
  open: boolean;
  onClose: () => void;
  refresh: () => Promise<unknown>;
}) {
  const start = () => ({
    id: {} as object,
    keyFor: idempotencyKeys(),
    fields: {} as FieldErrors,
    saving: false,
  });
  const [opening, setOpening] = React.useState(start);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setOpening(start());
  }
  const { id, keyFor, fields, saving } = opening;
  const current = React.useRef<object | null>(null);
  React.useLayoutEffect(() => {
    current.current = id;
    return () => {
      current.current = null;
    };
  }, [id]);
  const change = (patch: { fields?: FieldErrors; saving?: boolean }) =>
    setOpening((now) => (now.id === id ? { ...now, ...patch } : now));

  async function save<R>(
    request: (limit: AbortSignal, keyFor: (body: unknown) => string) => Promise<R | false>,
    options: Pick<SaveJob<R>, "name" | "message" | "onSaved" | "otherwise" | "limitMs">,
  ): Promise<void> {
    if (saving) return;
    change({ saving: true, fields: {} });
    await runSave<R>({
      ...options,
      request: (limit) => request(limit, keyFor),
      isCurrent: () => current.current === id,
      refresh,
      tell: notify,
      onSaved: (result) => {
        onClose();
        options.onSaved?.(result);
      },
      onFailed: (errors) => change({ fields: errors }),
    });
    change({ saving: false });
  }

  /** `invalid`: errors found before anything is sent. */
  return { fields, saving, save, invalid: (errors: FieldErrors) => change({ fields: errors }) };
}

/**
 * While `busy` every control in `container` is disabled, so none can keep the focus: the
 * container holds it, and it goes back where it was unless something else took it.
 */
export function useBusyFocus(busy: boolean, container: React.RefObject<HTMLElement | null>) {
  // A disabled control has already lost the focus by the time an effect runs.
  const last = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    const remember = (event: FocusEvent) => {
      if (event.target !== container.current && event.target instanceof HTMLElement) {
        last.current = event.target;
      }
    };
    document.addEventListener("focusin", remember);
    return () => document.removeEventListener("focusin", remember);
  }, [container]);

  const before = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const box = container.current;
    const now = document.activeElement;
    if (busy) {
      if (!box?.contains(last.current) || (now !== document.body && !box.contains(now))) return;
      before.current = last.current;
      box.focus();
    } else {
      if (box && (now === box || now === document.body)) before.current?.focus();
      before.current = null;
    }
  }, [busy, container]);
}
