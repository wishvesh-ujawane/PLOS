import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useToast } from "~/components/ui/Toast";
import { useSyncActions } from "~/lib/sync/provider";
import { createDecisionGuard } from "./decision-guard";
import { decideApproval } from "./offline";
import type { Approval } from "./schemas";

/** A reject waits behind an Undo toast before it's queued (the web's 10 s, DESIGN §8.14). */
const REJECT_UNDO_MS = 10_000;
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/**
 * Deciding proposals (PRD §7.16, DESIGN §8.22), wherever they are listed. A decided
 * one is in `hidden` at once. A reject can be undone for 10 s, or until the screen is
 * left. Decisions work offline. `openId` is the proposal open beside a list, if any.
 */
export function useDecisions(openId: string | null = null) {
  const { queueChange } = useSyncActions();
  const toast = useToast();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [decidedNow, setDecidedNow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guard] = useState(() => createDecisionGuard(Date.now));
  // Once the change is on screen: the next proposal is where the last one was.
  useLayoutEffect(() => guard.moved(), [guard, openId, hidden]);
  const undoable = useRef(
    new Map<
      string,
      { timer: ReturnType<typeof setTimeout>; approval: Approval; hideToast: () => void }
    >(),
  );

  const show = useCallback(
    (id: string) => {
      guard.release(id);
      setHidden((cur) => {
        const next = new Set(cur);
        next.delete(id);
        return next;
      });
    },
    [guard],
  );
  const hide = (id: string) => {
    setHidden((cur) => new Set(cur).add(id));
    setDecidedNow(true);
  };

  const queue = useCallback(
    async (
      a: Approval,
      decision: "approve" | "reject",
      editedPayload?: Record<string, unknown>,
    ): Promise<boolean> => {
      try {
        await queueChange(decideApproval, {
          id: a.id,
          kind: a.kind,
          title: a.title,
          decision,
          ...(editedPayload ? { editedPayload } : {}),
        });
        return true;
      } catch {
        setError(SAVE_FAILED);
        show(a.id);
        return false;
      }
    },
    [queueChange, show],
  );

  // Leaving the screen queues the rejects still in their undo window, and their toasts go
  // with them: their Undo couldn't bring the approval back any more.
  useFocusEffect(
    useCallback(() => {
      const pending = undoable.current;
      return () => {
        for (const { timer, approval, hideToast } of pending.values()) {
          clearTimeout(timer);
          hideToast();
          void queue(approval, "reject");
        }
        pending.clear();
        setDecidedNow(false);
      };
    }, [queue]),
  );

  /** Both answer false when nothing was decided: it failed, or the tap was too soon. */
  async function approve(a: Approval, editedPayload?: Record<string, unknown>): Promise<boolean> {
    if (!guard.begin(a.id)) return false;
    setError(null);
    if (!(await queue(a, "approve", editedPayload))) return false;
    hide(a.id);
    toast(`Approved: ${a.title}`);
    return true;
  }

  function reject(a: Approval): boolean {
    if (!guard.begin(a.id)) return false;
    setError(null);
    hide(a.id);
    const timer = setTimeout(() => {
      undoable.current.delete(a.id);
      void queue(a, "reject");
    }, REJECT_UNDO_MS);
    const hideToast = toast(`Rejected: ${a.title}`, {
      label: "Undo",
      onPress: () => {
        clearTimeout(timer);
        undoable.current.delete(a.id);
        show(a.id);
      },
    });
    undoable.current.set(a.id, { timer, approval: a, hideToast });
    return true;
  }

  return {
    /** Decided here; the saved list still has them until it's refreshed. */
    hidden,
    /** Something was decided since this screen was opened or returned to. */
    decidedNow,
    error,
    approve,
    reject,
  };
}
