"use client";

import * as React from "react";
import Link from "next/link";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { SplitRow, SplitView } from "@/components/layout/SplitView";
import { useSplitSelection } from "@/components/layout/use-split-selection";
import { useToday } from "@/components/layout/use-today";
import { ApprovalCard } from "@/components/ui/approval-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { diffDays, todayIst } from "@/lib/dates";
import { apiFetch } from "@/lib/query";
import { proposalFacts } from "./proposal-facts";
import {
  decisionUrl,
  editableField,
  eyebrowFor,
  sourceLabel,
  useApprovals,
  useRefreshApprovals,
  type Approval,
} from "./use-approvals";
import { useApprovalDecisions } from "./use-decisions";

function expiry(iso: string): { label: string; soon: boolean } {
  const days = diffDays(todayIst(), todayIst(new Date(iso)));
  if (days <= 0) return { label: "Expires today", soon: true };
  if (days === 1) return { label: "Expires tomorrow", soon: true };
  return { label: `Expires in ${days} days`, soon: false };
}

/**
 * Approvals inbox (PRD §7.16, DESIGN §8.22, §11.1, §14.11). From 700 px: the proposals
 * with the open one beside them (§8.30), and the next one opens after each decision. On a
 * phone: the cards. `#approval-<id>` opens the page at that proposal (the Board links to it).
 */
export function ApprovalsInbox() {
  const approvals = useApprovals();
  const refresh = useRefreshApprovals();
  const { hidden, busy, error, setError, hide, show, approve, reject } = useApprovalDecisions();
  const selection = useSplitSelection();
  const [selecting, setSelecting] = React.useState(false);
  const [bulking, setBulking] = React.useState<"APPROVE" | "REJECT" | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [editing, setEditing] = React.useState<Approval | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editError, setEditError] = React.useState<string | undefined>();
  // The Library item the last approval made, so it can be opened (B-09).
  const [added, setAdded] = React.useState<{ title: string; href: string } | null>(null);
  const today = useToday();
  const items = (approvals.data?.items ?? []).filter((a) => !hidden.has(a.id));
  const openIndex = items.findIndex((a) => a.id === selection.id);
  const open = items[openIndex];

  // Opened from the Board at one proposal: once the list is there, go to it.
  const loaded = approvals.data !== undefined;
  const { wide, open: openItem } = selection;
  const openLinked = React.useEffectEvent((hash: string) => {
    if (wide) openItem(hash.slice("#approval-".length));
    else document.getElementById(hash.slice(1))?.focus();
  });
  React.useEffect(() => {
    const { hash } = window.location;
    if (loaded && hash.startsWith("#approval-")) openLinked(hash);
  }, [loaded]);

  /** After a decision beside the list, the next proposal takes its place. */
  async function decideApprove(a: Approval, editedPayload?: Record<string, unknown>) {
    const next = selection.peek(a.id);
    const result = await approve(a, editedPayload);
    if (result.ok) {
      selection.advance(a.id, next);
      const title = typeof editedPayload?.title === "string" ? editedPayload.title : a.title;
      setAdded(result.libraryHref ? { title, href: result.libraryHref } : null);
    }
    return result;
  }
  function decideReject(a: Approval) {
    selection.advance(a.id, selection.peek(a.id));
    reject(a);
  }
  function startEdit(a: Approval) {
    setEditing(a);
    setEditTitle(String(a.proposal[editableField(a)]));
    setEditError(undefined);
  }
  const toggle = (id: string, on: boolean) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const card = (a: Approval, onSelectedChange?: (on: boolean) => void) => {
    const ex = expiry(a.expiresAt);
    return (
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
        onSelectedChange={onSelectedChange}
        onApprove={() => void decideApprove(a)}
        onEdit={typeof a.proposal[editableField(a)] === "string" ? () => startEdit(a) : undefined}
        onReject={() => decideReject(a)}
      />
    );
  };

  const row = (a: Approval) => {
    const ex = expiry(a.expiresAt);
    return (
      <ListRow
        key={a.id}
        leading={
          selecting ? (
            <label className="grid size-11 cursor-pointer place-items-center">
              <input
                type="checkbox"
                checked={selected.has(a.id)}
                onChange={(e) => toggle(a.id, e.target.checked)}
                aria-label={`Select '${a.title}'`}
                className="size-5 accent-accent"
              />
            </label>
          ) : undefined
        }
        title={a.title}
        secondary={
          <>
            <span>{eyebrowFor(a)}</span>
            <span className={ex.soon ? "font-semibold text-attention" : undefined}>{ex.label}</span>
          </>
        }
        onOpen={() => selection.open(a.id)}
        actions={<SplitRow id={a.id} current={a.id === selection.current} />}
      />
    );
  };

  async function bulk(decision: "APPROVE" | "REJECT") {
    const ids = [...selected];
    if (ids.length === 0) return;
    const chosen = items.filter((a) => selected.has(a.id));
    const actionIds = chosen.filter((a) => a.kind === "ACTION").map((a) => a.id);
    const memories = chosen.filter((a) => a.kind === "MEMORY");
    setError(null);
    setBulking(decision);
    if (selection.id && ids.includes(selection.id)) selection.leave(selection.id);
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

  const page = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="min-w-0 animate-rise space-y-2">
            <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">AI</p>
            <h1 className="text-page font-semibold desktop:text-hero">Approvals</h1>
            <p className="text-body text-ink-muted tablet:hidden">
              What PLOS suggested, waiting for your yes or no.
            </p>
          </div>
          <p className="mt-1 text-body text-ink-muted">
            AI proposals that need your decision. They expire after 7 days.
          </p>
        </div>
        {items.length > 1 || selecting ? (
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
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface p-2 shadow-float tablet:top-0">
          <span className="flex-1 whitespace-nowrap px-2 text-body" aria-live="polite">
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

      {added ? (
        <Notice tone="success">
          <span className="break-words">Added to your Library: {added.title}.</span>{" "}
          <Link
            href={added.href}
            className="inline-flex min-h-11 items-center text-accent underline tablet:min-h-8"
          >
            Open it
          </Link>
        </Notice>
      ) : null}

      <QueryRegion
        query={approvals}
        loadingLabel="Loading approvals"
        isEmpty={() => items.length === 0}
        empty={
          <EmptyState
            title="Nothing waiting for you."
            description="AI proposals that need a decision show up here."
          />
        }
      >
        {() =>
          wide ? (
            <ul aria-label="Pending approvals" data-split-rows className="split-rows">
              {items.map(row)}
            </ul>
          ) : (
            <ul className="space-y-3" aria-label="Pending approvals">
              {items.map((a) => (
                <li key={a.id}>{card(a, selecting ? (on) => toggle(a.id, on) : undefined)}</li>
              ))}
            </ul>
          )
        }
      </QueryRegion>
    </div>
  );

  const facts = open ? proposalFacts(open, today) : [];
  return (
    <>
      <SplitView
        selection={selection}
        phone="list"
        listLabel="Approvals list"
        list={page}
        title={
          open ? `Proposal ${openIndex + 1} of ${items.length}` : loaded ? "Proposal" : undefined
        }
        nothing={{
          title: "No proposal selected.",
          description: "Pick one to read it in full and decide.",
        }}
      >
        {open ? (
          <div key={open.id} className="space-y-6">
            {card(open)}
            {facts.length > 0 ? (
              <section aria-labelledby="proposal-facts" className="space-y-2">
                <h3 id="proposal-facts" className="text-subheading font-semibold">
                  What it sets
                </h3>
                <dl>
                  {facts.map((f) => (
                    <div
                      key={f.label}
                      className="flex gap-4 border-t border-line py-2 text-body first:border-t-0"
                    >
                      <dt className="w-24 shrink-0 text-ink-muted">{f.label}</dt>
                      <dd className="min-w-0 flex-1 whitespace-pre-wrap break-words">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </div>
        ) : loaded ? (
          <EmptyState
            title="This proposal isn't waiting any more."
            description="It was decided or it expired. Pick another one from the list."
          />
        ) : null}
      </SplitView>

      <Dialog
        open={editing !== null}
        busy={editing !== null && busy.has(editing.id)}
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
                const result = await decideApprove(editing, {
                  ...editing.proposal,
                  [editableField(editing)]: editTitle.trim(),
                });
                if (result.ok) {
                  setEditing((now) => (now?.id === editing.id ? null : now));
                } else if (result.fieldError) setEditError(result.fieldError);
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
    </>
  );
}
