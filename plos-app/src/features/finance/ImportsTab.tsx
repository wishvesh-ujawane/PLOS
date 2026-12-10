"use client";

import Link from "next/link";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip, type StatusTone } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { formatDay, formatTime, todayIst } from "@/lib/dates";
import { useImportHistory, type ImportBatchRow } from "./use-finance";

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

/** Imports tab (DESIGN §14.5): every upload and sync, newest first. */
export function ImportsTab() {
  const history = useImportHistory();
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
      <CardContent>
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
                const status = STATUS[b.status];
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
                    <StatusChip tone={status.tone}>{status.label}</StatusChip>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryRegion>
      </CardContent>
    </Card>
  );
}
