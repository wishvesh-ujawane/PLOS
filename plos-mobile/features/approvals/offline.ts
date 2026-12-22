import type { QueuedChange } from "~/lib/sync/outbox";
import { queueAction } from "~/lib/sync/registry";
import type { Approval } from "./schemas";

/**
 * Approving and rejecting work offline (PRD FR-MOB-04). An AI action can be
 * approved with an edited payload; a memory is approved as it is, because
 * editing a memory is online-only (FR-MOB-06).
 */
export const decideApproval = queueAction<{
  id: string;
  kind: Approval["kind"];
  title: string;
  decision: "approve" | "reject";
  editedPayload?: Record<string, unknown>;
}>("approval.decide", {
  build: ({ id, kind, title, decision, editedPayload }) => ({
    method: "POST",
    path:
      kind === "MEMORY" ? `/api/memories/${id}/${decision}` : `/api/ai-actions/${id}/${decision}`,
    body: kind === "ACTION" && decision === "approve" && editedPayload ? { editedPayload } : {},
    label: `${decision === "approve" ? "Approve" : "Reject"}: ${title}`,
  }),
});

const DECISION_PATH = /^\/api\/(?:ai-actions|memories)\/([^/]+)\/(?:approve|reject)$/;

/** Approvals with a decision waiting to be sent leave the list at once. Pure. */
export function withWaitingApprovals<T extends { id: string }>(
  items: readonly T[],
  waiting: readonly QueuedChange[],
): T[] {
  const decided = new Set(
    waiting
      .filter((c) => c.action === decideApproval.name)
      .map((c) => DECISION_PATH.exec(c.path)?.[1])
      .filter((id): id is string => id !== undefined),
  );
  return items.filter((item) => !decided.has(item.id));
}
