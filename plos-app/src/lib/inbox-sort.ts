/** Pure client rules for "Sort with AI" (API §7.6). The requests are passed in. */
import { BULK_DECIDE_MAX } from "@/lib/validations/approval";
import type { Suggestion } from "@/lib/validations/inbox";

/** FR-INB-06: what "Accept" takes, and what the owner reads first. */
export function splitForReview(waiting: Suggestion[]) {
  return {
    ready: waiting.filter((s) => !s.needsReview),
    review: waiting.filter((s) => s.needsReview),
  };
}

interface Decide {
  /** Approves up to `BULK_DECIDE_MAX` actions; one result each. */
  actions: (ids: string[]) => Promise<Array<{ ok: boolean }>>;
  /** Memories have no bulk endpoint (API §7.16). */
  memory: (id: string) => Promise<unknown>;
}

/** Accepts each suggestion; one failure (or failed group) doesn't stop the rest. */
export async function acceptSuggestions(ready: Suggestion[], decide: Decide) {
  const ids = ready.filter((s) => s.kind === "ACTION").map((s) => s.id);
  let failed = 0;
  for (let i = 0; i < ids.length; i += BULK_DECIDE_MAX) {
    const group = ids.slice(i, i + BULK_DECIDE_MAX);
    try {
      failed += (await decide.actions(group)).filter((r) => !r.ok).length;
    } catch {
      failed += group.length;
    }
  }
  for (const memory of ready.filter((s) => s.kind === "MEMORY")) {
    try {
      await decide.memory(memory.id);
    } catch {
      failed += 1;
    }
  }
  return { accepted: ready.length - failed, failed };
}
