"use client";

import { useMemo, useState } from "react";
import { TrendingUp, TrendingDown, Scale } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFinanceSummary } from "@/hooks/useFinance";
import { ACCOUNT_KIND_LABEL, formatCurrency, istCurrentMonthClient } from "./formatters";

export function MonthSummaryPanel() {
  const [month, setMonth] = useState<string>(istCurrentMonthClient());
  const { data, isLoading, error } = useFinanceSummary(month);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="sum-month">Month</Label>
          <Input
            id="sum-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || istCurrentMonthClient())}
            className="w-[160px]"
          />
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load summary: {(error as Error).message}
        </div>
      )}

      {!isLoading && data && data.currencies.length === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          No transactions in this month yet. Log one from the Transactions tab.
        </div>
      )}

      {data?.currencies.map((c) => (
        <CurrencyBlock key={c.currency} bucket={c} />
      ))}
    </div>
  );
}

type Bucket = NonNullable<ReturnType<typeof useFinanceSummary>["data"]>["currencies"][number];

function CurrencyBlock({ bucket }: { bucket: Bucket }) {
  return (
    <div className="space-y-3">
      {/* Three stat cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          icon={TrendingUp}
          label="Income"
          value={formatCurrency(bucket.totalIncome, bucket.currency)}
          tone="income"
        />
        <StatCard
          icon={TrendingDown}
          label="Expense"
          value={formatCurrency(bucket.totalExpense, bucket.currency)}
          tone="expense"
        />
        <StatCard
          icon={Scale}
          label="Net"
          value={formatCurrency(bucket.net, bucket.currency)}
          tone={Number(bucket.net) >= 0 ? "income" : "expense"}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <AccountsBlock bucket={bucket} />
        <CategoriesBlock bucket={bucket} />
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  tone: "income" | "expense";
}) {
  const color =
    tone === "income" ? "text-emerald-400" : "text-red-400";
  const bg =
    tone === "income" ? "bg-emerald-500/10" : "bg-red-500/10";
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${bg}`}>
          <Icon className={`h-5 w-5 ${color}`} />
        </div>
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="truncate text-lg font-semibold">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function AccountsBlock({ bucket }: { bucket: Bucket }) {
  const [sortDesc, setSortDesc] = useState(true);
  const accounts = useMemo(() => {
    const arr = [...bucket.byAccount];
    arr.sort((a, b) => {
      const cmp = Number(b.balance) - Number(a.balance);
      return sortDesc ? cmp : -cmp;
    });
    return arr;
  }, [bucket.byAccount, sortDesc]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>By account</CardTitle>
        <button
          type="button"
          onClick={() => setSortDesc((s) => !s)}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          Sort: {sortDesc ? "high → low" : "low → high"}
        </button>
      </CardHeader>
      <CardContent className="pt-0">
        {accounts.length === 0 ? (
          <div className="text-xs text-muted-foreground">No accounts in this currency.</div>
        ) : (
          <ul className="divide-y divide-border/40">
            {accounts.map((a) => (
              <li key={a.accountId} className="flex items-center justify-between py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{a.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {ACCOUNT_KIND_LABEL[a.kind] ?? a.kind}
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm tabular-nums">
                  {formatCurrency(a.balance, bucket.currency)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CategoriesBlock({ bucket }: { bucket: Bucket }) {
  // Show EXPENSE categories proportionally — that's the chart that matters
  // for the "where did my money go" question. Income shown below as a
  // small secondary list.
  const expenseCats = bucket.byCategory.filter((c) => c.kind === "EXPENSE");
  const incomeCats = bucket.byCategory.filter((c) => c.kind === "INCOME");
  const expenseTotal = Number(bucket.totalExpense);

  return (
    <Card>
      <CardHeader>
        <CardTitle>By category</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {expenseCats.length === 0 ? (
          <div className="text-xs text-muted-foreground">No spending in this month.</div>
        ) : (
          <ul className="space-y-2">
            {expenseCats.map((c) => {
              const amt = Number(c.amount);
              const pct = expenseTotal > 0 ? Math.round((amt / expenseTotal) * 100) : 0;
              return (
                <li key={c.categoryId ?? "uncategorised"} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 shrink-0 rounded-sm"
                        style={{ background: c.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.name}</span>
                    </div>
                    <div className="shrink-0 font-mono text-xs tabular-nums">
                      {formatCurrency(c.amount, bucket.currency)}{" "}
                      <span className="text-muted-foreground">· {pct}%</span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, background: c.color }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {incomeCats.length > 0 && (
          <div className="mt-4 border-t border-border/40 pt-3">
            <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
              Income sources
            </div>
            <ul className="space-y-1">
              {incomeCats.map((c) => (
                <li
                  key={c.categoryId ?? "uncategorised-income"}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-sm"
                      style={{ background: c.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{c.name}</span>
                  </div>
                  <div className="shrink-0 font-mono text-xs tabular-nums text-emerald-400">
                    {formatCurrency(c.amount, bucket.currency)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
