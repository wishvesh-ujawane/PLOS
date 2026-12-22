"use client";

import * as React from "react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { ApprovalCard } from "@/components/ui/approval-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { dismissToast, notify, notifyUndo } from "@/components/ui/toast";
import { diffDays, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import {
  decisionUrl,
  editableField,
  eyebrowFor,
  sourceLabel,
  useApprovals,
  useRefreshApprovals,
  type Approval,
} from "./use-approvals";

const REJECT_UNDO_MS = 10_000;

function expiry(iso: string): { label: string; soon: boolean } {
  const days = diffDays(todayIst(), todayIst(new Date(iso)));
  if (days <= 0) return { label: "Expires today", soon: true };
  if (days === 1) return { label: "Expires tomorrow", soon: true };
  return { label: `Expires in ${days} days`, soon: false };
}

/**
 * Approvals inbox (PRD §7.16, DESIGN §8.22, §11.1). Approve and reject update
 * the list at once. A reject waits 10 s behind an Undo toast before it is
 * sent, or until the page is left; bulk decisions are available in select mode.
 * `#approval-<id>` opens the page at that proposal (the Board links to it).
 */
export function ApprovalsInbox() {
  const approvals = useApprovals();
  const [hidden, setHidden] = React.useState<Set<string>>(new Set());
  const [selecting, setSelecting] = React.useState(false);
  const [bulking, setBulking] = React.useState<"APPROVE" | "REJECT" | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Approval | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editError, setEditError] = React.useState<string | undefined>();
  const pendingRejects = React.useRef(
    new Map<
      string,
      { approval: Approval; timer: ReturnType<typeof setTimeout>; toast: string | number }
    >(),
  );
  const refresh = useRefreshApprovals();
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

  // Opened from the Board at one proposal: once the list is there, go to it.
  const loaded = approvals.data !== undefined;
  React.useEffect(() => {
    if (!loaded || !window.location.hash.startsWith("#approval-")) return;
    document.getElementById(window.location.hash.slice(1))?.focus();
  }, [loaded]);

  async function approve(a: Approval, editedPayload?: Record<string, unknown>) {
    setError(null);
    setBusyFor(a.id, true);
    try {
      if (a.kind === "MEMORY") {
        // A memory is edited first, then approved (API §7.16).
        if (editedPayload) {
          await apiFetch(`/api/memories/${a.id}`, {
            method: "PATCH",
            body: { content: editedPayload.content },
          });
        }
        await apiFetch(decisionUrl(a, "approve"), { method: "POST" });
      } else {
        await apiFetch(decisionUrl(a, "approve"), {
          method: "POST",
          body: editedPayload ? { editedPayload } : {},
        });
      }
      hide([a.id]);
      notify(`Approved: ${a.title}`);
      void refresh();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setEditError(Object.values(err.fields)[0]);
        return false;
      }
      setError(err instanceof ApiError ? err.message : "Couldn't approve. Try again.");
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) void refresh();
      return false;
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

  async function bulk(decision: "APPROVE" | "REJECT") {
    const ids = [...selected];
    if (ids.length === 0) return;
    const items = (approvals.data?.items ?? []).filter((a) => selected.has(a.id));
    const actionIds = items.filter((a) => a.kind === "ACTION").map((a) => a.id);
    const memories = items.filter((a) => a.kind === "MEMORY");
    setError(null);
    setBulking(decision);
    hide(ids);
    try {
      const results: Array<{ id: string; ok: boolean }> = [];
      if (actionIds.length > 0) {
        const r = await apiFetch<{ results: Array<{ id: string; ok: boolean }> }>(
          "/api/ai-actions/bulk",
          { method: "POST", body: { ids: actionIds, decision } },
        );
        results.push(...r.results);
      }
      // Memories have no bulk endpoint: each is decided on its own (API §7.16).
      for (const m of memories) {
        const ok = await apiFetch(decisionUrl(m, decision === "APPROVE" ? "approve" : "reject"), {
          method: "POST",
        }).then(
          () => true,
          () => false,
        );
        results.push({ id: m.id, ok });
      }
      const failed = results.filter((r) => !r.ok).map((r) => r.id);
      show(failed);
      notify(`${decision === "APPROVE" ? "Approved" : "Rejected"} ${ids.length - failed.length}`);
      if (failed.length) setError(`${failed.length} couldn't be decided. They're still listed.`);
    } catch {
      show(ids);
      setError("Couldn't save your decisions. Nothing changed. Try again.");
    } finally {
      setBulking(null);
      setSelected(new Set());
      setSelecting(false);
      void refresh();
    }
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="min-w-0 animate-rise space-y-2">
            <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">AI</p>
            <h1 className="text-page font-semibold desktop:text-hero">Approvals</h1>
            <p className="text-body text-ink-muted">
              What PLOS suggested, waiting for your yes or no.
            </p>
          </div>
          <p className="mt-1 text-body text-ink-muted">
            AI proposals that need your decision. They expire after 7 days.
          </p>
        </div>
        {approvals.data && approvals.data.items.length > 1 ? (
          <Button
            variant="secondary"
            onClick={() => {
              setSelecting((v) => !v);
              setSelected(new Set());
            }}
          >
            {selecting ? "Cancel" : "Select"}
          </Button>
        ) : null}
      </div>

      {selecting ? (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface p-2 shadow-float">
          <span className="flex-1 px-2 text-body" aria-live="polite">
            {selected.size} selected
          </span>
          <Button
            variant="ghost"
            disabled={selected.size === 0 || bulking === "APPROVE"}
            loading={bulking === "REJECT"}
            onClick={() => void bulk("REJECT")}
          >
            Reject selected
          </Button>
          <Button
            disabled={selected.size === 0 || bulking === "REJECT"}
            loading={bulking === "APPROVE"}
            onClick={() => void bulk("APPROVE")}
          >
            Approve selected
          </Button>
        </div>
      ) : null}

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={approvals}
        loadingLabel="Loading approvals"
        isEmpty={(data) => data.items.every((a) => hidden.has(a.id))}
        empty={
          <EmptyState
            title="Nothing waiting for you."
            description="AI proposals that need a decision show up here."
          />
        }
      >
        {(data) => (
          <ul className="space-y-3" aria-label="Pending approvals">
            {data.items
              .filter((a) => !hidden.has(a.id))
              .map((a) => {
                const ex = expiry(a.expiresAt);
                return (
                  <li key={a.id}>
                    <ApprovalCard
                      id={`approval-${a.id}`}
                      eyebrow={eyebrowFor(a)}
                      title={a.title}
                      reason={a.reason}
                      sourceLabel={sourceLabel(a.source.type)}
                      sourceHref={a.source.link}
                      expiresLabel={ex.label}
                      expiringSoon={ex.soon}
                      busy={busy.has(a.id)}
                      selected={selected.has(a.id)}
                      onSelectedChange={
                        selecting
                          ? (on) =>
                              setSelected((cur) => {
                                const next = new Set(cur);
                                if (on) next.add(a.id);
                                else next.delete(a.id);
                                return next;
                              })
                          : undefined
                      }
                      onApprove={() => void approve(a)}
                      onEdit={
                        typeof a.proposal[editableField(a)] === "string"
                          ? () => {
                              setEditing(a);
                              setEditTitle(String(a.proposal[editableField(a)]));
                              setEditError(undefined);
                            }
                          : undefined
                      }
                      onReject={() => reject(a)}
                    />
                  </li>
                );
              })}
          </ul>
        )}
      </QueryRegion>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit and approve"
        dirty={editing !== null && editTitle !== String(editing.proposal[editableField(editing)])}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              loading={editing ? busy.has(editing.id) : false}
              onClick={async () => {
                if (!editing) return;
                if (!editTitle.trim()) {
                  setEditError(editing.kind === "MEMORY" ? "Write the memory." : "Enter a title.");
                  return;
                }
                const ok = await approve(editing, {
                  ...editing.proposal,
                  [editableField(editing)]: editTitle.trim(),
                });
                if (ok) setEditing(null);
              }}
            >
              Approve
            </Button>
          </>
        }
      >
        <Field label={editing?.kind === "MEMORY" ? "Memory" : "Title"} error={editError}>
          {(p) => (
            <Input
              {...p}
              value={editTitle}
              maxLength={editing?.kind === "MEMORY" ? 500 : 200}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          )}
        </Field>
      </Dialog>
    </div>
  );
}
