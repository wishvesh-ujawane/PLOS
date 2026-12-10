"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { ApprovalCard } from "@/components/ui/approval-card";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { APPROVALS_KEY, decisionUrl, type Approval } from "./use-approvals";

const SLOT_LABELS: Record<string, string> = { WEEKNIGHT: "weeknight", WEEKEND: "weekend" };

function effortLabel(proposal: Record<string, unknown>): string | null {
  const minutes = typeof proposal.effortMin === "number" ? proposal.effortMin : null;
  const slot = typeof proposal.slot === "string" ? SLOT_LABELS[proposal.slot] : undefined;
  if (minutes === null) return null;
  return slot ? `${minutes} min · ${slot}` : `${minutes} min`;
}

/**
 * A coach's next steps (FR-BIZ-05, FR-HLT-05): up to 3 proposals in the
 * dashed "Proposed" style; Approve turns one into a task, Reject drops it.
 * "Suggest next steps" asks the coach again (rule-based when the AI is off).
 */
export function CoachSteps({
  title,
  steps,
  suggestUrl,
  sourceLabel,
  emptyText,
  onChanged,
}: {
  title: string;
  steps: Approval[];
  suggestUrl: string;
  sourceLabel: string;
  emptyText: string;
  onChanged: () => Promise<unknown>;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [suggesting, setSuggesting] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();

  async function suggest() {
    setSuggesting(true);
    setError(null);
    try {
      const result = await apiFetch<{ aiStatus: "OK" | "FALLBACK" }>(suggestUrl, {
        method: "POST",
      });
      setPaused(result.aiStatus === "FALLBACK");
      await Promise.all([onChanged(), client.invalidateQueries({ queryKey: APPROVALS_KEY })]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't get next steps. Try again.");
    } finally {
      setSuggesting(false);
    }
  }

  async function decide(step: Approval, decision: "approve" | "reject") {
    setBusy(step.id);
    setError(null);
    try {
      await apiFetch(decisionUrl(step, decision), {
        method: "POST",
        ...(decision === "approve" ? { body: {} } : {}),
      });
      notify(decision === "approve" ? `Added task: ${step.title}` : "Step dropped");
      await Promise.all([
        onChanged(),
        client.invalidateQueries({ queryKey: APPROVALS_KEY }),
        client.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
      void onChanged();
    } finally {
      setBusy(null);
    }
  }

  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-heading font-semibold">
          {title}
        </h2>
        <Button variant="secondary" size="sm" onClick={() => void suggest()} loading={suggesting}>
          <Sparkles aria-hidden="true" />
          {steps.length > 0 ? "Suggest again" : "Suggest next steps"}
        </Button>
      </div>
      {paused ? (
        <Notice tone="neutral">AI is paused. Showing rule-based suggestions.</Notice>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {steps.length === 0 ? (
        <p className="text-body text-ink-muted">{emptyText}</p>
      ) : (
        <div className="space-y-3">
          {steps.map((s) => {
            const effort = effortLabel(s.proposal);
            return (
              <ApprovalCard
                key={s.id}
                eyebrow={effort ? `Next step · ${effort}` : "Next step"}
                title={s.title}
                reason={s.reason}
                sourceLabel={sourceLabel}
                expiresLabel={`Expires ${formatRelativeDay(todayIst(new Date(s.expiresAt)), today).toLowerCase()}`}
                onApprove={() => void decide(s, "approve")}
                onReject={() => void decide(s, "reject")}
                busy={busy === s.id}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
