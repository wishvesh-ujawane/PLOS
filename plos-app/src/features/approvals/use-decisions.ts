"use client";

import * as React from "react";
import { dismissToast, notify, notifyUndo } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/query";
import { decisionUrl, libraryLink, useRefreshApprovals, type Approval } from "./use-approvals";

const REJECT_UNDO_MS = 10_000;
/** An approval that takes longer is given up, so its form can be used again. */
const APPROVE_LIMIT_MS = 30_000;

interface PendingReject {
  approval: Approval;
  timer: ReturnType<typeof setTimeout>;
  toast: string | number;
}

export type ApproveResult =
  { ok: true; libraryHref: string | null } | { ok: false; fieldError?: string };

/**
 * Deciding single proposals (PRD §7.16, DESIGN §8.22, §11.1), wherever they are
 * listed. A decided one is in `hidden` at once. A reject waits 10 s behind an Undo
 * toast before it is sent, or until the page is left.
 */
export function useApprovalDecisions() {
  const refresh = useRefreshApprovals();
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = React.useState<ReadonlySet<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const pendingRejects = React.useRef(new Map<string, PendingReject>());

  const hide = (ids: string[]) => setHidden((cur) => new Set([...cur, ...ids]));
  const show = (ids: string[]) =>
    setHidden((cur) => new Set([...cur].filter((id) => !ids.includes(id))));
  const setBusyFor = (id: string, on: boolean) =>
    setBusy((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function sendReject(a: Approval) {
    pendingRejects.current.delete(a.id);
    try {
      await apiFetch(decisionUrl(a, "reject"), { method: "POST" });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) {
        setError("Couldn't reject a proposal. It's back in the list. Try again.");
        show([a.id]);
      }
    } finally {
      void refresh();
    }
  }

  // Leaving (another page, or closing the tab) sends the rejects still waiting for
  // their undo window and removes their toasts, whose Undo could no longer work.
  const refreshLater = React.useRef(refresh);
  React.useEffect(() => {
    refreshLater.current = refresh;
  });
  React.useEffect(() => {
    const pending = pendingRejects.current;
    const flush = () => {
      const waiting = [...pending.values()];
      pending.clear();
      if (waiting.length === 0) return;
      const sent = waiting.map(({ approval, timer, toast }) => {
        clearTimeout(timer);
        dismissToast(toast);
        return apiFetch(decisionUrl(approval, "reject"), { method: "POST", keepalive: true }).catch(
          (err: unknown) => {
            if (err instanceof ApiError && err.status === 409) return;
            notify(`Couldn't reject '${approval.title}'. It's still in Approvals.`);
          },
        );
      });
      void Promise.all(sent).then(() => refreshLater.current());
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  /** `editedPayload`: "Edit and approve"; its field error is returned for the form to show. */
  async function approve(
    a: Approval,
    editedPayload?: Record<string, unknown>,
  ): Promise<ApproveResult> {
    setError(null);
    setBusyFor(a.id, true);
    const signal = AbortSignal.timeout(APPROVE_LIMIT_MS);
    let libraryHref: string | null = null;
    try {
      if (a.kind === "MEMORY") {
        // A memory is edited first, then approved (API §7.16).
        if (editedPayload) {
          await apiFetch(`/api/memories/${a.id}`, {
            method: "PATCH",
            body: { content: editedPayload.content },
            signal,
          });
        }
        await apiFetch(decisionUrl(a, "approve"), { method: "POST", signal });
      } else {
        const { target } = await apiFetch<{ target: { type: string; id: string } | null }>(
          decisionUrl(a, "approve"),
          { method: "POST", body: editedPayload ? { editedPayload } : {}, signal },
        );
        libraryHref = libraryLink(target);
      }
      hide([a.id]);
      notify(`Approved: ${a.title}`);
      void refresh();
      return { ok: true, libraryHref };
    } catch (err) {
      if (editedPayload && err instanceof ApiError && err.fields) {
        return { ok: false, fieldError: Object.values(err.fields)[0] };
      }
      setError(err instanceof ApiError ? err.message : "Couldn't approve. Try again.");
      // It may be decided after all: here, elsewhere, or by a request whose answer got lost.
      void refresh();
      return { ok: false };
    } finally {
      setBusyFor(a.id, false);
    }
  }

  function reject(a: Approval) {
    setError(null);
    hide([a.id]);
    const toast = notifyUndo(`Rejected: ${a.title}`, () => {
      const pending = pendingRejects.current.get(a.id);
      // Already sent: too late to undo.
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRejects.current.delete(a.id);
      show([a.id]);
    });
    pendingRejects.current.set(a.id, {
      approval: a,
      timer: setTimeout(() => {
        dismissToast(toast);
        void sendReject(a);
      }, REJECT_UNDO_MS),
      toast,
    });
  }

  return { hidden, busy, error, setError, hide, show, approve, reject };
}
