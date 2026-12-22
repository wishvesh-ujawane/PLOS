"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { AiBadge } from "./badge";
import { Button } from "./button";

/**
 * Approval card (DESIGN §8.22, §3.5): dashed border, type eyebrow, proposal,
 * "Why:" reason, "From:" source, expiry, then Approve · Edit · Reject. In
 * select mode a checkbox allows bulk decisions.
 */
export function ApprovalCard({
  id,
  eyebrow,
  title,
  reason,
  sourceLabel,
  sourceHref,
  expiresLabel,
  expiringSoon = false,
  selected,
  onSelectedChange,
  onApprove,
  onEdit,
  onReject,
  busy = false,
}: {
  /** Lets a link open the page at this card. */
  id?: string;
  eyebrow: string;
  title: string;
  reason?: string | null;
  sourceLabel: string;
  sourceHref?: string | null;
  expiresLabel: string;
  expiringSoon?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  onApprove: () => void;
  onEdit?: () => void;
  onReject: () => void;
  busy?: boolean;
}) {
  const titleId = React.useId();
  return (
    <article
      id={id}
      tabIndex={id ? -1 : undefined}
      aria-labelledby={titleId}
      className="rounded-lg border border-dashed border-line-strong bg-surface p-4 focus:outline-2 focus:outline-offset-2 focus:outline-accent desktop:p-6 scroll-mt-20"
    >
      <div className="flex items-start gap-3">
        {onSelectedChange ? (
          <input
            type="checkbox"
            checked={selected ?? false}
            onChange={(e) => onSelectedChange(e.target.checked)}
            aria-label={`Select '${title}'`}
            className="mt-1 size-5 accent-accent"
          />
        ) : null}
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="flex items-center gap-2 text-eyebrow font-semibold uppercase text-ink-muted">
            <AiBadge static />
            {eyebrow}
          </p>
          <h3 id={titleId} className="text-subheading font-semibold text-ink">
            {title}
          </h3>
          {reason ? (
            <p className="text-small text-ink-muted">
              <span className="font-semibold text-ink">Why: </span>
              {reason}
            </p>
          ) : null}
          <p className="text-small text-ink-muted">
            <span className="font-semibold text-ink">From: </span>
            {sourceHref ? (
              <Link href={sourceHref} className="underline underline-offset-4 hover:text-ink">
                {sourceLabel}
              </Link>
            ) : (
              sourceLabel
            )}
            <span aria-hidden="true"> · </span>
            <span className={cn(expiringSoon && "font-semibold text-attention")}>
              {expiresLabel}
            </span>
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
        <Button variant="ghost" onClick={onReject} disabled={busy}>
          Reject
        </Button>
        {onEdit ? (
          <Button variant="secondary" onClick={onEdit} disabled={busy}>
            Edit
          </Button>
        ) : null}
        <Button onClick={onApprove} loading={busy}>
          Approve
        </Button>
      </div>
    </article>
  );
}
