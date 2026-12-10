"use client";

import * as React from "react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart } from "@/components/ui/charts/charts";
import { Dialog } from "@/components/ui/dialog";
import { Field, MoneyInput } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Money } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatDay, todayIst } from "@/lib/dates";
import { formatMoney, toPaise } from "@/lib/money";
import { ApiError, apiFetch } from "@/lib/query";
import {
  useHoldings,
  useLoans,
  useNetWorth,
  useRefreshFinance,
  type Holdings,
  type Loan,
} from "./use-finance";

const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

function returnPct(value: string, invested: string): string {
  const inv = toPaise(invested);
  if (inv === 0) return "—";
  const pct = ((toPaise(value) - inv) * 100) / inv;
  return `${pct >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%`;
}

/** Investments & loans tab (DESIGN §14.5, FR-FIN-07, FR-FIN-10). */
export function InvestmentsTab() {
  const holdings = useHoldings();
  return (
    <div className="space-y-5">
      <NetWorthCard />
      <QueryRegion
        query={holdings}
        loadingLabel="Loading holdings"
        isEmpty={(h) => h === null}
        empty={
          <EmptyState
            title="No planner data yet"
            description="Holdings and loans come from the Master Planner. Sync it, or upload its backup file."
          />
        }
      >
        {(h) => (h ? <HoldingsCard h={h} /> : null)}
      </QueryRegion>
      <LoansCard />
    </div>
  );
}

function NetWorthCard() {
  const trend = useNetWorth();
  const today = todayIst();
  return (
    <Card as="section" aria-labelledby="net-worth-card">
      <CardHeader>
        <CardTitle as="h2" id="net-worth-card">
          Net worth
        </CardTitle>
      </CardHeader>
      <CardContent>
        <QueryRegion
          query={trend}
          loadingLabel="Loading net worth"
          isEmpty={(points) => points.length === 0}
          empty={
            <p className="text-body text-ink-muted">
              The trend starts with the first planner sync.
            </p>
          }
        >
          {(points) => {
            const last = points[points.length - 1]!;
            return (
              <LineChart
                summary={`Net worth is ${formatMoney(last.netWorth)} as of ${formatDay(
                  todayIst(new Date(last.takenAt)),
                  { today },
                )}${
                  points.length === 1
                    ? ". The trend line starts after your next planner sync with changes."
                    : `, across ${points.length} planner snapshots.`
                }`}
                categories={points.map((p) => formatDay(todayIst(new Date(p.takenAt)), { today }))}
                series={[
                  {
                    name: "Net worth",
                    kind: "actual",
                    values: points.map((p) => toPaise(p.netWorth) / 100),
                  },
                  {
                    name: "Liquid",
                    kind: "other",
                    values: points.map((p) => toPaise(p.liquidAssets) / 100),
                  },
                ]}
                format={(n) => formatMoney(n)}
                axisFormat={(n) => formatMoney(n, { compact: true })}
              />
            );
          }}
        </QueryRegion>
      </CardContent>
    </Card>
  );
}

function HoldingsCard({ h }: { h: Holdings }) {
  return (
    <Card as="section" aria-labelledby="holdings-card">
      <CardHeader>
        <CardTitle as="h2" id="holdings-card">
          Holdings
        </CardTitle>
        <p className="text-small text-ink-muted">
          From the planner, {formatDay(todayIst(new Date(h.snapshot.takenAt)))}.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-body">
          <caption className="sr-only">Holdings from the latest planner data</caption>
          <thead className="bg-surface-sunken text-small font-semibold">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Name
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Value
              </th>
              <th scope="col" className="hidden px-3 py-2 text-right tablet:table-cell">
                Invested
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Return
              </th>
              <th scope="col" className="hidden px-3 py-2 text-right tablet:table-cell">
                Monthly SIP
              </th>
            </tr>
          </thead>
          <tbody>
            {h.holdings.map((x) => (
              <tr key={x.id} className="border-t border-line">
                <td className="px-3 py-2">
                  {x.name}
                  <span className="block text-small text-ink-muted">
                    {x.category}
                    {x.isLiquid ? "" : " · not liquid"}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Money value={x.currentValue} />
                </td>
                <td className="hidden px-3 py-2 text-right tablet:table-cell">
                  <Money value={x.invested} />
                </td>
                <td className="px-3 py-2 text-right tabular">
                  {returnPct(x.currentValue, x.invested)}
                </td>
                <td className="hidden px-3 py-2 text-right tablet:table-cell">
                  <Money value={x.monthlySip} />
                </td>
              </tr>
            ))}
            {h.assets.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <td className="px-3 py-2">
                  {a.name}
                  <span className="block text-small text-ink-muted">{a.group}</span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Money value={a.amount} />
                </td>
                <td className="hidden tablet:table-cell" />
                <td className="px-3 py-2 text-right text-ink-muted">—</td>
                <td className="hidden tablet:table-cell" />
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function LoansCard() {
  const loans = useLoans();
  const [editing, setEditing] = React.useState<Loan | null>(null);
  return (
    <Card as="section" aria-labelledby="loans-detail">
      <CardHeader>
        <CardTitle as="h2" id="loans-detail">
          Loans
        </CardTitle>
        <p className="text-small text-ink-muted">
          The planner keeps only the amount left. Add each loan&apos;s EMI and rate once to see
          months left and try a prepayment.
        </p>
      </CardHeader>
      <CardContent>
        <QueryRegion
          query={loans}
          loadingLabel="Loading loans"
          isEmpty={(rows) => rows.length === 0}
          empty={<p className="text-body text-ink-muted">No loans in the planner.</p>}
        >
          {(rows) => (
            <ul className="divide-y divide-line">
              {rows.map((l) => (
                <li
                  key={l.liabilityKey}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-body font-semibold">{l.name}</p>
                    <p className="text-small text-ink-muted">
                      <Money value={l.outstanding} /> left
                      {l.emi ? ` · EMI ${formatMoney(l.emi)}` : ""}
                      {l.annualRatePct !== null ? ` · ${l.annualRatePct}% a year` : ""}
                      {l.monthsLeft !== null ? ` · ${l.monthsLeft} months left` : ""}
                    </p>
                  </div>
                  <Button variant="secondary" onClick={() => setEditing(l)}>
                    {l.emi ? "EMI and prepayment" : "Add EMI"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </QueryRegion>
      </CardContent>
      <LoanDialog loan={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}

function LoanDialog({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const refresh = useRefreshFinance();
  const [seen, setSeen] = React.useState<Loan | null>(null);
  const [emi, setEmi] = React.useState<string | null>(null);
  const [rate, setRate] = React.useState("");
  const [prepay, setPrepay] = React.useState<string | null>(null);
  const [whatIf, setWhatIf] = React.useState<{
    newEndDate: string;
    monthsSaved: number;
    interestSaved: string | null;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  if (loan !== seen) {
    setSeen(loan);
    setEmi(loan?.emi ?? null);
    setRate(loan?.annualRatePct?.toString() ?? "");
    setPrepay(null);
    setWhatIf(null);
    setError(null);
    setSaved(false);
  }
  if (!loan) return null;
  const key = encodeURIComponent(loan.liabilityKey);

  async function saveTerms() {
    if (!emi) return setError("Enter the EMI.");
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/loans/${key}/terms`, {
        method: "PUT",
        body: { emi, annualRatePct: rate.trim() === "" ? null : Number(rate) },
      });
      notify("EMI saved");
      setSaved(true);
      setWhatIf(null);
      await refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function tryPrepay() {
    if (!prepay) return setError("Enter an amount to prepay.");
    setBusy(true);
    setError(null);
    try {
      setWhatIf(
        await apiFetch(`/api/finance/loans/${key}/prepay-preview`, {
          method: "POST",
          body: { amount: prepay },
        }),
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={loan.name}
      description={`${formatMoney(loan.outstanding)} left, from the planner.`}
    >
      <div className="space-y-5">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <form
          className="grid items-end gap-3 tablet:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void saveTerms();
          }}
        >
          <Field label="EMI">
            {(p) => <MoneyInput {...p} value={emi} onValueChange={setEmi} />}
          </Field>
          <Field label="Interest rate (% a year)" optional>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </form>
        {loan.emi || saved ? (
          <form
            className="space-y-3 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void tryPrepay();
            }}
          >
            <div className="grid items-end gap-3 tablet:grid-cols-[1fr_auto]">
              <Field label="Prepay once" hint="A what-if. Nothing is saved.">
                {(p) => <MoneyInput {...p} value={prepay} onValueChange={setPrepay} />}
              </Field>
              <Button type="submit" variant="secondary" loading={busy}>
                See the effect
              </Button>
            </div>
            {whatIf ? (
              <p className="text-body" role="status">
                Ends {formatDay(whatIf.newEndDate)}, {whatIf.monthsSaved} months sooner
                {whatIf.interestSaved !== null
                  ? `, saving about ${formatMoney(whatIf.interestSaved)} in interest.`
                  : ". Add the rate to see the interest saved."}
              </p>
            ) : null}
          </form>
        ) : null}
      </div>
    </Dialog>
  );
}
