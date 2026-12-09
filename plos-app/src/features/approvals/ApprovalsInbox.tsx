"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { ApprovalCard } from "@/components/ui/approval-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify, notifyUndo } from "@/components/ui/toast";
import { diffDays, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import {
  APPROVALS_KEY,
  decisionUrl,
  editableField,
  eyebrowFor,
  sourceLabel,
  useApprovals,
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
 * sent; bulk decisions are available in select mode.
 */
export function ApprovalsInbox() {
  const client = useQueryClient();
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
    new Map<string, { approval: Approval; timer: ReturnType<typeof setTimeout> }>(),
  );

  const refresh = React.useCallback(
    () => client.invalidateQueries({ queryKey: APPROVALS_KEY }),
    [client],
  );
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

  const sendReject = React.useCallback(
    async (a: Approval) => {
      pendingRejects.current.delete(a.id);
      try {
        await apiFetch(decisionUrl(a, "reject"), { method: "POST" });
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 409)) {
          setError("Couldn't reject a proposal. It's back in the list. Try again.");
          setHidden((cur) => new Set([...cur].filter((x) => x !== a.id)));
        }
      } finally {
        void refresh();
      }
    },
    [refresh],
  );

  // Leaving the page sends any rejects still waiting for their undo window.
  React.useEffect(() => {
    const pending = pendingRejects.current;
    return () => {
      for (const { approval, timer } of pending.values()) {
        clearTimeout(timer);
        void apiFetch(decisionUrl(approval, "reject"), { method: "POST" }).catch(() => {});
      }
      pending.clear();
    };
  }, []);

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
      await client.invalidateQueries({ queryKey: [a.kind === "MEMORY" ? "memories" : "tasks"] });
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
    pendingRejects.current.set(a.id, {
      approval: a,
      timer: setTimeout(() => void sendReject(a), REJECT_UNDO_MS),
    });
    notifyUndo(`Rejected: ${a.title}`, () => {
      const pending = pendingRejects.current.get(a.id);
      if (pending) clearTimeout(pending.timer);
      pendingRejects.current.delete(a.id);
      show([a.id]);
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
      await client.invalidateQueries({ queryKey: ["tasks"] });
      await client.invalidateQueries({ queryKey: ["memories"] });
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
