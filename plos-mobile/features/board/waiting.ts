import type { QueuedChange } from "~/lib/sync/outbox";
import { completeTask, uncompleteTask } from "~/features/tasks/offline";

/**
 * The Board with this phone's waiting changes applied (ARCHITECTURE §19.5):
 * a task ticked here shows as done in Do now and Today until the refreshed
 * ranking drops it. Pure.
 */
export function doneTaskIds(waiting: readonly QueuedChange[]): Set<string> {
  const done = new Set<string>();
  for (const change of waiting) {
    const id = /^\/api\/tasks\/([^/]+)\/(?:complete|uncomplete)$/.exec(change.path)?.[1];
    if (!id) continue;
    if (change.action === completeTask.name) done.add(id);
    if (change.action === uncompleteTask.name) done.delete(id);
  }
  return done;
}

/** Plural helper for the progress lines. */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
