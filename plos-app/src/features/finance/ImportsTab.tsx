"use client";

import * as React from "react";
import Link from "next/link";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip, type StatusTone } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatDay, formatTime, todayIst } from "@/lib/dates";
import { ApiError } from "@/lib/query";
import { useImportHistory, useUndoImport, type ImportBatchRow } from "./use-finance";

const SOURCE_LABELS: Record<string, string> = {
  FINANCE_CLARITY_CSV: "Finance Clarity CSV",
  PLANNER_JSON: "Planner file",
  PLANNER_SYNC: "Planner sync",
};

const STATUS: Record<ImportBatchRow["status"], { label: string; tone: StatusTone }> = {
  APPLIED: { label: "Imported", tone: "ok" },
  PREVIEW: { label: "Waiting to confirm", tone: "attention" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  FAILED: { label: "Failed", tone: "danger" },
};

const statusOf = (b: ImportBatchRow): { label: string; tone: StatusTone } =>
  b.errorCode === "UNDONE" ? { label: "Undone", tone: "neutral" } : STATUS[b.status];

const transactions = (n: number) => `${n.toLocaleString("en-IN")} transaction${n === 1 ? "" : "s"}`;

/** Imports tab (DESIGN §14.5): every upload and sync, newest first; a CSV import can be undone. */
export function ImportsTab() {
  const history = useImportHistory();
  const undo = useUndoImport();
  const [undoing, setUndoing] = React.useState<ImportBatchRow | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function confirmUndo() {
    if (!undoing) return;
    setError(null);
    try {
      const { removedCount } = await undo.mutateAsync(undoing.id);
      notify(`Import undone. ${transactions(removedCount)} removed.`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't undo the import. Check your connection and try again.",
      );
    } finally {
      setUndoing(null);
    }
  }

  const today = todayIst();
  return (
    <Card as="section" aria-labelledby="imports-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="imports-card">
          Import history
        </CardTitle>
        <Link href="/finance/import" className={buttonVariants({ variant: "secondary" })}>
          Import a file
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <QueryRegion
          query={history}
          loadingLabel="Loading import history"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <EmptyState
              title="Nothing imported yet"
              description="Upload a Finance Clarity CSV, or press Sync to PLOS in the Master Planner."
            />
          }
        >
          {(rows) => (
            <ul className="divide-y divide-line">
              {rows.map((b) => {
                const at = new Date(b.appliedAt ?? b.createdAt);
                const status = statusOf(b);
                return (
                  <li
                    key={b.id}
                    id={`batch-${b.id}`}
                    className="flex flex-wrap items-start justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="text-body font-semibold">
                        {SOURCE_LABELS[b.source] ?? b.source}
                      </p>
                      <p className="text-small text-ink-muted">
                        {formatDay(todayIst(at), { today })}, {formatTime(at)} ·{" "}
                        {b.source === "FINANCE_CLARITY_CSV"
                          ? `${b.counts.new} new, ${b.counts.duplicate} already imported`
                          : `${b.counts.rows} items`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.source === "FINANCE_CLARITY_CSV" &&
                      b.status === "APPLIED" &&
                      b.counts.new > 0 ? (
                        <Button
                          variant="ghost"
                          onClick={() => setUndoing(b)}
                          aria-label={`Undo the import of ${formatDay(todayIst(at), { today })}, ${formatTime(at)}`}
                        >
                          Undo
                        </Button>
                      ) : null}
                      <StatusChip tone={status.tone}>{status.label}</StatusChip>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryRegion>
        <ConfirmDialog
          open={undoing !== null}
          onOpenChange={(open) => !open && setUndoing(null)}
          title="Undo this import?"
          description={
            undoing
              ? `${transactions(undoing.counts.new)} from this import will be deleted from PLOS. Your categories and mappings stay, and you can import the file again.`
              : undefined
          }
          confirmLabel="Undo import"
          loading={undo.isPending}
          onConfirm={() => void confirmUndo()}
        />
      </CardContent>
    </Card>
  );
}
