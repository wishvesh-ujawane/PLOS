"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { formatMinutes } from "@/lib/dates";
import type { Proposal } from "./use-planning";
import { durationLabel } from "./timeline";

/**
 * Re-plan review (DESIGN §14.4a): before/after per change with its own
 * checkbox; nothing changes until "Apply selected".
 */
export function ReviewPanel({
  proposal,
  selected,
  onToggle,
  containerTitle,
  unplacedTitles,
  onApply,
  onDiscard,
  applying,
  applyLabel = "Apply selected",
  discardLabel = "Discard",
}: {
  proposal: Proposal;
  selected: ReadonlySet<string>;
  onToggle: (changeId: string, on: boolean) => void;
  containerTitle: (id: string) => string | undefined;
  unplacedTitles: string[];
  onApply?: () => void;
  onDiscard?: () => void;
  applying?: boolean;
  applyLabel?: string;
  discardLabel?: string;
}) {
  return (
    <section aria-label="Proposed changes" className="space-y-3">
      {proposal.aiStatus === "FALLBACK" ? (
        <Notice tone="neutral">
          AI is paused. Here&apos;s a rule-based fill of your free time with Today&apos;s tasks.
        </Notice>
      ) : null}
      {proposal.changes.length === 0 ? (
        <p className="text-body text-ink-muted">
          No free time fits these tasks. Free up a block or shorten them.
        </p>
      ) : (
        <ul className="space-y-2">
          {proposal.changes.map((c) => {
            const where = c.containerId ? containerTitle(c.containerId) : null;
            return (
              <li
                key={c.changeId}
                className="flex items-start gap-3 rounded-md border border-dashed border-accent p-2"
              >
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-[var(--color-accent)]"
                  checked={selected.has(c.changeId)}
                  onChange={(e) => onToggle(c.changeId, e.target.checked)}
                  aria-label={
                    c.type === "move"
                      ? `Move '${c.title}' to ${formatMinutes(c.startMin)}`
                      : `Add '${c.title}' at ${formatMinutes(c.startMin)}`
                  }
                />
                <div className="min-w-0 flex-1 text-body">
                  <p className="font-semibold">{c.title}</p>
                  <p className="text-small text-ink-muted">
                    <span className="line-through">
                      {c.before
                        ? `${formatMinutes(c.before.startMin)} · ${durationLabel(c.before.endMin - c.before.startMin)}`
                        : "Not scheduled"}
                    </span>{" "}
                    →{" "}
                    <span className="tabular text-ink">
                      {formatMinutes(c.startMin)} · {durationLabel(c.endMin - c.startMin)}
                    </span>
                    {c.type === "move" ? "" : where ? ` in ${where}` : " in a free gap"}
                  </p>
                  {c.reason ? <p className="text-small text-ink-muted">Why: {c.reason}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {unplacedTitles.length > 0 ? (
        <div className="text-small text-ink-muted">
          <p className="font-semibold">Didn&apos;t fit today</p>
          <ul className="list-disc pl-5">
            {unplacedTitles.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {onApply || onDiscard ? (
        <div className="flex flex-wrap gap-2">
          {onApply ? (
            <Button loading={applying} onClick={onApply}>
              {applyLabel}
            </Button>
          ) : null}
          {onDiscard ? (
            <Button variant="ghost" onClick={onDiscard}>
              {discardLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
