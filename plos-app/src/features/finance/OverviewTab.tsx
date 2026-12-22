"use client";

import Link from "next/link";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StackedBarChart } from "@/components/ui/charts/charts";
import { ProgressBar } from "@/components/ui/progress";
import { Money, Stat } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/states";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { formatMoney, toPaise } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useOverview, type Overview } from "./use-finance";

const STALE_PLANNER_DAYS = 30;

const ago = (iso: string | null, today: string) =>
  iso ? formatRelativeDay(todayIst(new Date(iso)), today).toLowerCase() : null;

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

const rupees = (v: string) => toPaise(v) / 100;

/** Overview tab (DESIGN §14.5). */
export function OverviewTab() {
  const overview = useOverview();
  return (
    <QueryRegion
      query={overview}
      loadingLabel="Loading finance overview"
      isEmpty={(o) => !o.freshness.lastCsvImportAt && !o.freshness.lastPlannerSnapshotAt}
      empty={
        <Card>
          <CardContent className="p-4">
            <EmptyState
              title="No finance data yet"
              description="Import a Finance Clarity CSV for spending, and sync the Master Planner for plans, balances and goals."
              action={
                <div className="flex flex-wrap gap-2">
                  <Link href="/finance/import" className={buttonVariants()}>
                    Import a file
                  </Link>
                  <Link
                    href="/settings/connections"
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    Connect the planner
                  </Link>
                </div>
              }
            />
          </CardContent>
        </Card>
      }
    >
      {(o) => <OverviewBody o={o} />}
    </QueryRegion>
  );
}

function OverviewBody({ o }: { o: Overview }) {
  const today = todayIst();
  const csv = ago(o.freshness.lastCsvImportAt, today);
  const planner = ago(o.freshness.lastPlannerSnapshotAt, today);
  const plannerStale =
    !o.freshness.lastPlannerSnapshotAt ||
    daysSince(o.freshness.lastPlannerSnapshotAt) > STALE_PLANNER_DAYS;
  const outflows = o.budgets.filter((b) => b.section === "OUTFLOW");
  const over = outflows.filter((b) => toPaise(b.actual) > toPaise(b.planned)).length;
  // Refunds can outweigh spending; such a line has no bar, so its amount is said in words.
  const refunded = outflows
    .filter((b) => toPaise(b.actual) < 0)
    .map((b) => `${b.name} (${formatMoney(b.actual)})`);
  const corrections = o.savingsCorrections;
  const hasCorrections = [corrections.increase, corrections.spent, corrections.transfer].some(
    (v) => toPaise(v) > 0,
  );

  return (
    <div className="space-y-5">
      <p className="text-small text-ink-muted">
        {csv ? `CSV imported ${csv}` : "No CSV import yet"} ·{" "}
        <Link
          href="/settings/connections"
          className={cn("underline", plannerStale && "font-semibold text-attention")}
        >
          {planner ? `Planner synced ${planner}` : "Planner not synced yet"}
        </Link>{" "}
        ·{" "}
        <Link href="/finance/import" className="font-semibold text-accent underline">
          Import
        </Link>
      </p>

      <section
        aria-label="Key numbers"
        className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-4"
      >
        <Card>
          <CardContent className="p-4">
            <Stat
              label="Net worth"
              value={o.netWorth ? <Money value={o.netWorth} /> : "—"}
              comparison={o.netWorth ? "From the latest planner data" : "Sync the planner"}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <Stat
              label="Liquid assets"
              value={o.liquidAssets ? <Money value={o.liquidAssets} /> : "—"}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <Stat
              label="Spent this month"
              value={<Money value={o.monthSpend} />}
              comparison={
                o.monthPlanned ? `of ${formatMoney(o.monthPlanned)} planned` : "No plan yet"
              }
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <Stat
              label="Emergency fund"
              value={o.emergencyFund ? <Money value={o.emergencyFund.current} /> : "—"}
              comparison={
                o.emergencyFund
                  ? `Target ${formatMoney(o.emergencyFund.target)} (6 months of expenses)`
                  : undefined
              }
            />
          </CardContent>
        </Card>
      </section>

      {outflows.length > 0 ? (
        <Card as="section" aria-labelledby="budget-chart">
          <CardHeader>
            <CardTitle as="h2" id="budget-chart">
              Budget vs actual
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StackedBarChart
              summary={[
                over > 0
                  ? `${over} of ${outflows.length} budget lines are over plan this month.`
                  : `All ${outflows.length} budget lines are within plan this month.`,
                refunded.length > 0 ? `More refunded than spent: ${refunded.join(", ")}.` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              data={outflows.map((b) => ({
                label: b.name,
                actual: rupees(b.actual),
                plan: rupees(b.planned),
              }))}
              format={(n) => formatMoney(n)}
              axisFormat={(n) => formatMoney(n, { compact: true })}
            />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-5 desktop:grid-cols-2">
        <Card as="section" aria-labelledby="goal-funding">
          <CardHeader>
            <CardTitle as="h2" id="goal-funding">
              Goal funding
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {o.goalFunding.length === 0 ? (
              <p className="text-body text-ink-muted">Goals appear once the planner syncs.</p>
            ) : (
              o.goalFunding.map((g) => (
                <div key={g.goalKey} className="space-y-1">
                  <p className="flex justify-between gap-2 text-body font-semibold">
                    <span>{g.name}</span>
                    <span className="tabular">
                      <Money value={g.saved} /> of <Money value={g.target} />
                    </span>
                  </p>
                  <ProgressBar
                    label={`${g.name} saved so far`}
                    value={rupees(g.saved)}
                    max={rupees(g.target) || 1}
                    valueText={
                      g.linked
                        ? `This month ${formatMoney(g.monthContributions)} of ${formatMoney(g.monthlyNeeded)} needed`
                        : `Needs ${formatMoney(g.monthlyNeeded)} a month. Link a savings category in Budgets to track contributions.`
                    }
                    behind={g.behind}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card as="section" aria-labelledby="loans-card">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle as="h2" id="loans-card">
              Loans
            </CardTitle>
            <Link
              href="/finance?tab=investments"
              className="text-small font-semibold text-accent hover:underline"
            >
              Details
            </Link>
          </CardHeader>
          <CardContent>
            {o.loans.length === 0 ? (
              <p className="text-body text-ink-muted">No loans in the planner.</p>
            ) : (
              <ul className="space-y-2">
                {o.loans.map((l) => (
                  <li key={l.liabilityKey} className="flex justify-between gap-2 text-body">
                    <span>{l.name}</span>
                    <span className="text-right">
                      <Money value={l.outstanding} />
                      <span className="block text-small text-ink-muted">
                        {l.monthsLeft !== null
                          ? `${l.monthsLeft} months left`
                          : l.emi
                            ? "EMI doesn't cover the interest"
                            : "Add the EMI to see months left"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {hasCorrections ? (
        <p className="text-small text-ink-muted">
          Savings corrections this month: increase {formatMoney(corrections.increase)} · spent{" "}
          <span className={cn(toPaise(corrections.spent) > 0 && "font-semibold text-attention")}>
            {formatMoney(corrections.spent)}
          </span>{" "}
          · transfer {formatMoney(corrections.transfer)}. They aren&apos;t counted as income or
          spending.
        </p>
      ) : null}
    </div>
  );
}
