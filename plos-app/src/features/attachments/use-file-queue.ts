"use client";

import * as React from "react";
import { ApiError } from "@/lib/query";
import {
  attachmentProblem,
  MAX_FILES_PER_ITEM,
  TOO_MANY_FILES,
} from "@/lib/validations/attachment";
import { prepareFile } from "./prepare";
import { chosenProblem, fileName } from "./rules";
import { EMPTY_QUEUE, queueReducer } from "./state";
import { uploadFile, type Parent } from "./upload";

interface Job {
  name: string;
  blob?: Blob;
  /** The saved item it goes to; without one it waits for `send`. */
  parent?: Parent;
  resume?: { path: string; key: string };
  controller: AbortController;
}

interface Options {
  /** For an item that is already saved: files upload as soon as they are chosen. */
  parent?: Parent;
  /** How many files that item has. */
  saved?: number;
  onAttached?: () => void;
  /** Every file that was to go to a saved item is attached, or was taken out. */
  onNothingLeft?: () => void;
}

const errorText = (err: unknown) =>
  err instanceof ApiError ? (err.fields?.path ?? err.message) : "Try again.";

/**
 * Chosen files: prepared one at a time, then uploaded one at a time. Whatever isn't
 * attached yet is `pending`; leaving the component stops it.
 */
export function useFileQueue(options: Options = {}) {
  const [queue, dispatch] = React.useReducer(queueReducer, EMPTY_QUEUE);
  const jobs = React.useRef(new Map<string, Job>());
  const preparing = React.useRef<Promise<unknown>>(Promise.resolve());
  const uploading = React.useRef<Promise<unknown>>(Promise.resolve());
  const latest = React.useRef(options);
  React.useLayoutEffect(() => {
    latest.current = options;
  });
  React.useEffect(() => {
    const all = jobs.current;
    return () => all.forEach((job) => job.controller.abort());
  }, []);

  const unsent = () => [...jobs.current.values()].some((job) => job.parent);

  function run(key: string): Promise<unknown> {
    uploading.current = uploading.current.then(async () => {
      const job = jobs.current.get(key);
      if (!job?.blob || !job.parent) return;
      dispatch({ type: "started", key });
      try {
        const attached = await uploadFile(
          job as Job & { blob: Blob },
          job.parent,
          job.controller.signal,
          (progress) => dispatch({ type: "progress", key, progress }),
        );
        jobs.current.delete(key);
        dispatch({ type: "attached", key, attachmentId: attached.id });
        latest.current.onAttached?.();
        if (!unsent()) latest.current.onNothingLeft?.();
      } catch (err) {
        if (!job.controller.signal.aborted) {
          dispatch({ type: "failed", key, error: errorText(err) });
        }
      }
    });
    return uploading.current;
  }

  function prepare(key: string, file: File) {
    preparing.current = preparing.current.then(async () => {
      const job = jobs.current.get(key);
      if (!job) return;
      const drop = (problem: string) => {
        jobs.current.delete(key);
        dispatch({ type: "dropped", key, problem: `${file.name}: ${problem}` });
      };
      let blob: Blob;
      try {
        blob = await prepareFile(file);
      } catch {
        return drop("This picture can't be opened here. Use JPEG, PNG or WebP.");
      }
      if (jobs.current.get(key) !== job) return;
      const problem = attachmentProblem(blob.type, blob.size);
      if (problem) return drop(problem.message);
      job.blob = blob;
      job.name = fileName(file.name, blob.type);
      dispatch({ type: "ready", key, name: job.name, contentType: blob.type, size: blob.size });
      if (job.parent) void run(key);
    });
  }

  function add(files: File[]) {
    const { parent, saved = 0 } = latest.current;
    let room =
      MAX_FILES_PER_ITEM -
      saved -
      [...jobs.current.values()].filter((job) => parent || !job.parent).length;
    const problems = new Set<string>();
    const chosen: { key: string; file: File }[] = [];
    for (const file of files) {
      const problem = chosenProblem(file);
      if (problem) problems.add(`${file.name}: ${problem}`);
      else if (room <= 0) problems.add(TOO_MANY_FILES);
      else {
        room -= 1;
        const key = crypto.randomUUID();
        jobs.current.set(key, {
          name: file.name,
          controller: new AbortController(),
          ...(parent ? { parent } : {}),
        });
        chosen.push({ key, file });
      }
    }
    dispatch({
      type: "chosen",
      files: chosen.map(({ key, file }) => ({
        key,
        name: file.name,
        type: file.type,
        size: file.size,
      })),
      problems: [...problems],
    });
    chosen.forEach(({ key, file }) => prepare(key, file));
  }

  function remove(key: string) {
    const job = jobs.current.get(key);
    job?.controller.abort();
    jobs.current.delete(key);
    dispatch({ type: "removed", key });
    if (job?.parent && !unsent()) latest.current.onNothingLeft?.();
  }

  /** Uploads the waiting files to the item just saved; `false` if any wasn't attached. */
  async function send(parent: Parent): Promise<boolean> {
    dispatch({ type: "tidy" });
    const waiting = [...jobs.current].filter(([, job]) => job.blob && !job.parent);
    waiting.forEach(([, job]) => (job.parent = parent));
    await Promise.all(waiting.map(([key]) => run(key)));
    return !unsent();
  }

  function clear() {
    jobs.current.forEach((job) => job.controller.abort());
    jobs.current.clear();
    dispatch({ type: "clear" });
  }

  return {
    ...queue,
    preparing: queue.files.some((f) => f.status === "preparing"),
    pending: queue.files.some((f) => f.status !== "attached"),
    /** The names that will be sent with the next save. */
    waitingNames: () =>
      [...jobs.current.values()].filter((job) => job.blob && !job.parent).map((job) => job.name),
    hasFiles: () => jobs.current.size > 0,
    add,
    remove,
    retry: (key: string) => void run(key),
    send,
    clear,
    tidy: () => dispatch({ type: "tidy" }),
    forget: (attachmentId: string) => dispatch({ type: "forget", attachmentId }),
  };
}

export type FileQueue = ReturnType<typeof useFileQueue>;
