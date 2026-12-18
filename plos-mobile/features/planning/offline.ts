import { blockUpdateSchema } from "@/lib/validations/planning";
import type { QueuedChange } from "~/lib/sync/outbox";
import { queueAction } from "~/lib/sync/registry";
import type { Block } from "./schemas";

/**
 * Plan blocks: done and edit work offline (PRD FR-MOB-04). Adding, deleting,
 * scheduling a task, changing the day's work mode and re-planning are
 * online-only. Ticking a task block also completes its task on the server.
 */
export const completeBlock = queueAction<{ id: string; title: string }>("block.complete", {
  build: ({ id, title }) => ({
    method: "POST",
    path: `/api/planning/blocks/${id}/complete`,
    label: `Done: ${title}`,
  }),
});

export const editBlock = queueAction<{
  id: string;
  title: string;
  patch: {
    title?: string;
    startMin?: number;
    endMin?: number;
    kind?: Block["kind"];
    notes?: string | null;
    done?: boolean;
  };
}>("block.edit", {
  build: ({ id, title, patch }) => ({
    method: "PATCH",
    path: `/api/planning/blocks/${id}`,
    body: patch,
    label: `Plan: ${title}`,
  }),
});

const BLOCK_PATH = /^\/api\/planning\/blocks\/([^/]+)(\/complete)?$/;

/** The day's blocks with this phone's waiting changes, in time order. Pure. */
export function withWaitingBlocks(
  blocks: readonly Block[],
  waiting: readonly QueuedChange[],
): (Block & { waiting: boolean })[] {
  let rows = blocks.map((b) => ({ ...b, waiting: false }));
  for (const change of waiting) {
    const match = BLOCK_PATH.exec(change.path);
    if (!match) continue;
    const id = match[1];
    if (change.action === completeBlock.name) {
      rows = rows.map((b) => (b.id === id ? { ...b, done: true, waiting: true } : b));
    } else if (change.action === editBlock.name) {
      const patch = blockUpdateSchema.safeParse(change.body);
      if (!patch.success) continue;
      const p = patch.data;
      rows = rows.map((b) =>
        b.id === id
          ? {
              ...b,
              ...(p.title !== undefined ? { title: p.title } : {}),
              ...(p.startMin !== undefined ? { startMin: p.startMin } : {}),
              ...(p.endMin !== undefined ? { endMin: p.endMin } : {}),
              ...(p.kind !== undefined ? { kind: p.kind } : {}),
              ...(p.notes !== undefined ? { notes: p.notes } : {}),
              ...(p.done !== undefined ? { done: p.done } : {}),
              waiting: true,
            }
          : b,
      );
    }
  }
  return rows.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
}
