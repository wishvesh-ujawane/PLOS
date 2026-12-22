"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FileDrop, Switch } from "@/components/ui/field";
import { Stepper } from "@/components/ui/flow";
import { Notice } from "@/components/ui/notice";
import { Money, Stat } from "@/components/ui/stat";
import { ApiError, apiFetch } from "@/lib/query";
import {
  CLASS_LABELS,
  useCategories,
  useRefreshFinance,
  type FinanceClass,
} from "@/features/finance/use-finance";
import { MappingStep } from "./MappingStep";
import type { CsvPreview, PlannerPreview, Preview } from "./types";

const CSV_MAX = 4 * 1024 * 1024;
const PLANNER_MAX = 1024 * 1024;
const RULE_LABELS: Record<string, string> = {
  PAYMENT_METHOD: "Card bill payments → Debt payment",
  SAVINGS_CORRECTION: "Savings corrections → Correction (not counted)",
  NOTE_RULE: "Note rules",
};

const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't upload. Check your connection and try again.";

/**
 * Import wizard (DESIGN §9.5, ARCHITECTURE §5.3): Choose file → Preview →
 * Map categories → Confirm. A planner backup skips mapping.
 */
export function ImportWizard() {
  const router = useRouter();
  const refresh = useRefreshFinance();
  const categories = useCategories();
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [includeLikely, setIncludeLikely] = React.useState(false);

  const isCsv = preview?.source === "FINANCE_CLARITY_CSV";
  const steps = isCsv
    ? ["Choose file", "Preview", "Map categories", "Confirm"]
    : ["Choose file", "Preview", "Confirm"];
  const last = steps.length - 1;

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    const planner = file.name.toLowerCase().endsWith(".json");
    try {
      const p = await apiFetch<Preview>(
        planner ? "/api/imports/planner" : "/api/imports/finance-clarity",
        {
          method: "POST",
          body: form,
        },
      );
      setPreview(p);
      setIncludeLikely(false);
      setStep(1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  /** Drops the open preview (it would expire in 24 h anyway). */
  async function dropPreview() {
    if (preview?.id && preview.status === "PREVIEW" && !done) {
      await apiFetch(`/api/imports/${preview.id}`, { method: "DELETE" }).catch(() => null);
    }
  }

  async function leave() {
    setLeaving(true);
    await dropPreview();
    router.push("/finance?tab=imports");
  }

  async function startOver() {
    await dropPreview();
    setPreview(null);
    setError(null);
    setStep(0);
  }

  async function confirm() {
    if (!preview?.id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ status: string; newCount?: number; duplicateCount?: number }>(
        `/api/imports/${preview.id}/confirm`,
        { method: "POST", body: { includeLikelyDuplicates: includeLikely } },
      );
      await refresh();
      setDone(
        res.status === "APPLIED"
          ? `Imported ${res.newCount} new transaction${res.newCount === 1 ? "" : "s"}${
              res.duplicateCount ? `; ${res.duplicateCount} were already in PLOS` : ""
            }.`
          : res.status === "CREATED"
            ? "Planner data saved. Net worth, budgets and goals are updated."
            : "Already up to date. Nothing changed.",
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const csv = isCsv ? (preview as CsvPreview) : null;
  const unmapped = csv?.unmappedSources.length ?? 0;
  const invalid = (csv?.counts.invalid ?? 0) > 0;
  const unchanged = preview?.status === "UNCHANGED";
  const toImport = csv ? csv.counts.new + (includeLikely ? csv.counts.likelyDuplicate : 0) : 0;

  function next() {
    if (step === 0) return;
    if (invalid || unchanged) return void startOver();
    if (step < last) return setStep(step + 1);
    void confirm();
  }

  const continueLabel =
    step === 1 && (invalid || unchanged)
      ? "Choose another file"
      : step === last
        ? csv
          ? `Import ${toImport} new row${toImport === 1 ? "" : "s"}`
          : "Save planner data"
        : "Continue";
  const blocked = step === last && csv !== null && unmapped > 0;

  return (
    <main className="min-h-dvh bg-bg">
      <div className="mx-auto max-w-[880px] space-y-4 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="flex animate-rise items-center gap-2 text-page font-semibold desktop:text-hero">
            <Upload aria-hidden="true" className="size-6 text-accent" />
            Import
          </h1>
          <Button variant="ghost" loading={leaving} onClick={() => void leave()}>
            {done ? "Close" : "Cancel"}
          </Button>
        </header>

        {done ? (
          <Card>
            <CardContent className="space-y-3 p-4">
              <Notice tone="success">{done}</Notice>
              <div className="flex flex-wrap gap-2">
                <Link href="/finance" className={buttonVariants()}>
                  Open Finance
                </Link>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setDone(null);
                    setPreview(null);
                    setStep(0);
                  }}
                >
                  Import another file
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Stepper
            steps={steps}
            current={step}
            onBack={() => (step === 1 ? void startOver() : setStep(step - 1))}
            onContinue={next}
            continueLabel={step === 0 ? "Choose a file above" : continueLabel}
            continueLoading={busy}
            continueDisabled={step === 0 || blocked}
            continueHint={
              step === 0
                ? "Pick a Finance Clarity CSV or a Master Planner backup."
                : blocked
                  ? `Map ${unmapped} categor${unmapped === 1 ? "y" : "ies"} to continue`
                  : undefined
            }
          >
            {error ? (
              <div className="mb-4">
                <Notice tone="danger">{error}</Notice>
              </div>
            ) : null}
            {step === 0 ? (
              <FileDrop
                label="Choose file"
                accept=".csv,.json,text/csv,application/json"
                acceptLabel="Finance Clarity CSV or Master Planner backup (JSON)"
                maxBytes={CSV_MAX}
                onFile={(file) => {
                  if (file.name.toLowerCase().endsWith(".json") && file.size > PLANNER_MAX) {
                    setError("A planner backup can be at most 1 MB.");
                    return;
                  }
                  void upload(file);
                }}
              />
            ) : null}
            {step === 1 && csv ? <CsvPreviewStep p={csv} /> : null}
            {step === 1 && preview && !csv ? (
              <PlannerPreviewStep p={preview as PlannerPreview} />
            ) : null}
            {step === 2 && csv ? (
              <MappingStep
                preview={csv}
                categories={categories.data ?? []}
                onPreview={(p) => {
                  setPreview(p);
                  void categories.refetch();
                }}
              />
            ) : null}
            {step === last && step > 1 ? (
              <ConfirmStep
                preview={preview!}
                includeLikely={includeLikely}
                onIncludeLikely={setIncludeLikely}
              />
            ) : null}
          </Stepper>
        )}
      </div>
    </main>
  );
}

function CsvPreviewStep({ p }: { p: CsvPreview }) {
  return (
    <div className="space-y-4">
      <StatusChip>Finance Clarity CSV · {p.formatVersion === "fc-csv-v2" ? "v2" : "v1"}</StatusChip>
      {p.invalidRows.length > 0 ? (
        <Card
          as="section"
          aria-labelledby="invalid-rows"
          className="border-l-[5px] border-l-danger"
        >
          <CardHeader>
            <CardTitle as="h2" id="invalid-rows">
              {p.counts.invalid} invalid row{p.counts.invalid === 1 ? "" : "s"}. Nothing can be
              imported until the file is fixed.
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-body">
              {p.invalidRows.map((r, i) => (
                <li key={`${r.row}-${r.column}-${i}`}>
                  Row {r.row}, {r.column}: {r.reason}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <div className="grid grid-cols-2 gap-4 tablet:grid-cols-4">
        {(
          [
            ["Rows", p.counts.rows],
            ["New", p.counts.new],
            ["Already imported", p.counts.duplicate - p.counts.likelyDuplicate],
            ["Invalid", p.counts.invalid],
          ] as const
        ).map(([label, n]) => (
          <div key={label}>
            <Stat label={label} value={n} />
          </div>
        ))}
      </div>
      <Card as="section" aria-labelledby="totals">
        <CardHeader>
          <CardTitle as="h2" id="totals">
            New rows by class
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-body tablet:grid-cols-2">
            {(Object.keys(p.totals) as FinanceClass[]).map((c) => (
              <li key={c} className="flex justify-between gap-2">
                <span>{CLASS_LABELS[c]}</span>
                <Money value={p.totals[c]} />
              </li>
            ))}
          </ul>
          {p.unmappedSources.length > 0 ? (
            <p className="mt-2 text-small text-ink-muted">
              Totals grow as categories are mapped in the next step.
            </p>
          ) : null}
        </CardContent>
      </Card>
      {p.autoClassified.length > 0 ? (
        <section aria-labelledby="auto">
          <h2 id="auto" className="text-body font-semibold">
            Classified automatically
          </h2>
          <ul className="text-body">
            {p.autoClassified.map((a) => (
              <li key={a.rule}>
                {RULE_LABELS[a.rule] ?? a.rule}: {a.count}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {p.notices.map((n) => (
        <Notice key={n} tone="neutral">
          {n}
        </Notice>
      ))}
      {p.likelyDuplicates.length > 0 ? <LikelyDuplicates p={p} /> : null}
      {p.sample.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full text-body">
            <caption className="sr-only">First rows of the file</caption>
            <thead className="bg-surface-sunken text-small font-semibold">
              <tr>
                <th scope="col" className="px-3 py-2 text-left">
                  Date
                </th>
                <th scope="col" className="px-3 py-2 text-left">
                  Category
                </th>
                <th scope="col" className="px-3 py-2 text-left">
                  Class
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {p.sample.map((r) => (
                <tr key={r.row} className="border-t border-line">
                  <td className="px-3 py-2 tabular">{r.occurredOn}</td>
                  <td className="px-3 py-2">
                    {r.sourceCategory}
                    {r.duplicate ? (
                      <span className="block text-small text-ink-muted">Already imported</span>
                    ) : r.likelyDuplicate ? (
                      <span className="block text-small text-ink-muted">Possible duplicate</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">{r.class ? CLASS_LABELS[r.class] : "To map"}</td>
                  <td className="px-3 py-2 text-right">
                    <Money value={r.direction === "EXPENSE" ? `-${r.amount}` : r.amount} signed />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/** Rows that match a transaction already in PLOS under another category (skipped by default). */
function LikelyDuplicates({ p }: { p: CsvPreview }) {
  const more = p.counts.likelyDuplicate - p.likelyDuplicates.length;
  return (
    <Card as="section" aria-labelledby="likely-duplicates">
      <CardHeader>
        <CardTitle as="h2" id="likely-duplicates">
          Possible duplicates ({p.counts.likelyDuplicate})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-line text-body">
          {p.likelyDuplicates.map((r) => (
            <li key={r.row} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <p>
                  <span className="tabular">{r.occurredOn}</span> · {r.sourceCategory}
                </p>
                <p className="text-small text-ink-muted">
                  In PLOS as {r.existingCategory}
                  {r.note ? ` · ${r.note}` : ""}
                </p>
              </div>
              <Money
                value={r.direction === "EXPENSE" ? `-${r.amount}` : r.amount}
                signed
                className="shrink-0"
              />
            </li>
          ))}
        </ul>
        {more > 0 ? <p className="mt-2 text-small text-ink-muted">And {more} more.</p> : null}
      </CardContent>
    </Card>
  );
}

function PlannerPreviewStep({ p }: { p: PlannerPreview }) {
  return (
    <div className="space-y-4">
      <StatusChip>Master Planner backup</StatusChip>
      {p.status === "UNCHANGED" ? (
        <Notice tone="success">
          Already up to date. This is the same as your latest planner data.
        </Notice>
      ) : null}
      <div className="grid grid-cols-2 gap-4 tablet:grid-cols-4">
        <Stat label="Net worth" value={<Money value={p.totals.netWorth} />} />
        <Stat label="Assets" value={<Money value={p.totals.totalAssets} />} />
        <Stat label="Liabilities" value={<Money value={p.totals.totalLiabilities} />} />
        <Stat label="Liquid" value={<Money value={p.totals.liquidAssets} />} />
      </div>
      <p className="text-body text-ink-muted">
        {p.counts.holdings} holdings, {p.counts.assets} assets, {p.counts.liabilities} liabilities,{" "}
        {p.counts.inflows + p.counts.outflows} plan lines and {p.counts.goals} goals.
      </p>
      {p.notices.map((n) => (
        <Notice key={n} tone="neutral">
          {n}
        </Notice>
      ))}
    </div>
  );
}

function ConfirmStep({
  preview,
  includeLikely,
  onIncludeLikely,
}: {
  preview: Preview;
  includeLikely: boolean;
  onIncludeLikely: (include: boolean) => void;
}) {
  if (preview.source === "FINANCE_CLARITY_CSV") {
    const { counts } = preview;
    const adding = counts.new + (includeLikely ? counts.likelyDuplicate : 0);
    const skipped = counts.duplicate - (includeLikely ? counts.likelyDuplicate : 0);
    return (
      <div className="space-y-3 text-body">
        <p>
          {adding} new row{adding === 1 ? "" : "s"} will be imported
          {skipped > 0 ? `; ${skipped} already in PLOS are skipped` : ""}.
        </p>
        {counts.likelyDuplicate > 0 ? (
          <Switch
            label={`Also import ${counts.likelyDuplicate} possible duplicate${counts.likelyDuplicate === 1 ? "" : "s"}`}
            description="Turn this on only if they are separate transactions. Otherwise they would be counted twice."
            checked={includeLikely}
            onChange={onIncludeLikely}
          />
        ) : null}
        <p className="text-ink-muted">All or nothing: if anything fails, nothing is saved.</p>
      </div>
    );
  }
  return (
    <p className="text-body">
      A new planner snapshot will be saved. Earlier snapshots stay for the net-worth trend.
    </p>
  );
}
