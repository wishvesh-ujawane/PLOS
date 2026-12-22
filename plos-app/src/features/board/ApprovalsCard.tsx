"use client";

import * as React from "react";
import Link from "next/link";
import { useMoveGuard } from "@/components/layout/use-move-guard";
import { AiBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { eyebrowFor, needsReview, type Approval } from "@/features/approvals/use-approvals";
import { useApprovalDecisions } from "@/features/approvals/use-decisions";

/**
 * The Board's Approvals (FR-APR-03, DESIGN §14.1): the top proposals, decided in place
 * with the Approvals page's own rules. Ones about money, health or people are opened
 * there first. Stays mounted while empty: a reject may still be waiting for its Undo.
 */
export function ApprovalsCard({ count, top }: { count: number; top: Approval[] }) {
  const { hidden, busy, error, approve, reject } = useApprovalDecisions();
  const { moved, onClickCapture } = useMoveGuard();
  const titles = React.useRef(new Map<string, HTMLAnchorElement>());
  const reviewAll = React.useRef<HTMLAnchorElement>(null);
  const shown = top.filter((a) => !hidden.has(a.id));
  const left = count - (top.length - shown.length);

  /** The decided row goes away: the focus moves to the next one, else the one before (DESIGN §11.3). */
  function focusBeside(id: string) {
    const i = shown.findIndex((a) => a.id === id);
    const beside = shown[i + 1] ?? shown[i - 1];
    const target = beside ? titles.current.get(beside.id) : undefined;
    (target?.isConnected ? target : reviewAll.current)?.focus();
  }

  async function onApprove(a: Approval) {
    const row = titles.current.get(a.id)?.closest("li");
    if (!(await approve(a)).ok) return;
    moved();
    // Only if the focus was here: it may have moved on while this was being saved.
    const at = document.activeElement;
    if (!at || at === document.body || row?.contains(at)) focusBeside(a.id);
  }

  if (left <= 0 && hidden.size === 0) return null;
  return (
    <Card as="section" aria-labelledby="approvals-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle as="h2" id="approvals-card">
          {left > 0 ? `Approvals (${left})` : "Approvals"}
        </CardTitle>
        <Link
          ref={reviewAll}
          href="/approvals"
          className="text-small font-semibold text-accent hover:underline"
        >
          Review all
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {shown.length > 0 ? (
          <ul
            aria-label="Waiting for your decision"
            className="space-y-3"
            onClickCapture={onClickCapture}
          >
            {shown.map((a) => {
              const href = `/approvals#approval-${a.id}`;
              return (
                <li
                  key={a.id}
                  className="space-y-2 rounded-md border border-dashed border-line-strong p-3"
                >
                  <p className="flex items-center gap-2 text-eyebrow font-semibold uppercase text-ink-muted">
                    <AiBadge static />
                    {eyebrowFor(a)}
                  </p>
                  <div>
                    <Link
                      ref={(el) => {
                        if (el) titles.current.set(a.id, el);
                        else titles.current.delete(a.id);
                      }}
                      href={href}
                      className="break-words text-body font-semibold hover:underline"
                    >
                      {a.title}
                    </Link>
                    {a.reason ? <p className="text-small text-ink-muted">{a.reason}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {needsReview(a) ? (
                      <Link
                        href={href}
                        aria-label={`Review '${a.title}' before approving`}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        Review
                      </Link>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Approve '${a.title}'`}
                        loading={busy.has(a.id)}
                        onClick={() => void onApprove(a)}
                      >
                        Approve
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Reject '${a.title}'`}
                      disabled={busy.has(a.id)}
                      onClick={() => {
                        focusBeside(a.id);
                        reject(a);
                        moved();
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p role="status" className="text-small text-ink-muted">
            {left > 0 ? `${left} more waiting in Approvals.` : "Nothing else is waiting for you."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
