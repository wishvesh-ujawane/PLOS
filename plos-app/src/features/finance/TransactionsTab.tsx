"use client";

import * as React from "react";
import Link from "next/link";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip, type StatusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Money } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/states";
import { formatDay, todayIst } from "@/lib/dates";
import {
  CLASS_LABELS,
  METHOD_LABELS,
  useCategories,
  useTransactions,
  type FinanceClass,
  type PaymentMethod,
  type Transaction,
  type TransactionFilters,
} from "./use-finance";

const CLASS_TONE: Record<FinanceClass, StatusTone> = {
  SPEND: "neutral",
  INCOME: "ok",
  SAVING_TRANSFER: "ok",
  DEBT_PAYMENT: "neutral",
  RECONCILIATION: "attention",
};

const signed = (t: Transaction) => (t.direction === "EXPENSE" ? `-${t.amount}` : t.amount);

/** Transactions tab (DESIGN §14.5): read-only, filtered, newest first. */
export function TransactionsTab({ month }: { month?: string | undefined }) {
  const [filters, setFilters] = React.useState<TransactionFilters>({
    month: month ?? todayIst().slice(0, 7),
  });
  const [cursors, setCursors] = React.useState<Array<string | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const list = useTransactions(filters, cursor);
  const categories = useCategories();
  const update = (next: Partial<TransactionFilters>) => {
    setFilters((f) => ({ ...f, ...next }));
    setCursors([null]);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-3 p-4 tablet:grid-cols-4">
          <Field label="Month">
            {(p) => (
              <Input
                {...p}
                type="month"
                value={filters.month ?? ""}
                onChange={(e) => update({ month: e.target.value || undefined })}
              />
            )}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select
                {...p}
                value={filters.categoryId ?? ""}
                onChange={(e) => update({ categoryId: e.target.value || undefined })}
              >
                <option value="">All categories</option>
                {(categories.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Class">
            {(p) => (
              <Select
                {...p}
                value={filters.class ?? ""}
                onChange={(e) =>
                  update({ class: (e.target.value || undefined) as FinanceClass | undefined })
                }
              >
                <option value="">All classes</option>
                {(Object.keys(CLASS_LABELS) as FinanceClass[]).map((c) => (
                  <option key={c} value={c}>
                    {CLASS_LABELS[c]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Payment method">
            {(p) => (
              <Select
                {...p}
                value={filters.paymentMethod ?? ""}
                onChange={(e) =>
                  update({
                    paymentMethod: (e.target.value || undefined) as
                      PaymentMethod | "NONE" | undefined,
                  })
                }
              >
                <option value="">Any</option>
                {(Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {METHOD_LABELS[m]}
                  </option>
                ))}
                <option value="NONE">Not recorded</option>
              </Select>
            )}
          </Field>
        </CardContent>
      </Card>

      <QueryRegion
        query={list}
        loadingLabel="Loading transactions"
        isEmpty={(r) => r.data.length === 0 && cursors.length === 1}
        empty={
          <EmptyState
            title="No transactions here"
            description="Try another month or filter, or import your latest Finance Clarity export."
            action={
              <Link href="/finance/import" className="font-semibold text-accent underline">
                Import a CSV
              </Link>
            }
          />
        }
      >
        {(r) => (
          <div className="space-y-3">
            <TransactionTable rows={r.data} />
            <div className="flex justify-between gap-2">
              <Button
                variant="secondary"
                disabled={cursors.length === 1}
                onClick={() => setCursors((c) => c.slice(0, -1))}
              >
                Newer
              </Button>
              <Button
                variant="secondary"
                disabled={!r.meta.nextCursor}
                onClick={() => setCursors((c) => [...c, String(r.meta.nextCursor)])}
              >
                Older
              </Button>
            </div>
          </div>
        )}
      </QueryRegion>
    </div>
  );
}

function TransactionTable({ rows }: { rows: Transaction[] }) {
  const today = todayIst();
  return (
    <>
      <div className="hidden overflow-x-auto rounded-md border border-line tablet:block">
        <table className="w-full text-body">
          <caption className="sr-only">Imported transactions, newest first</caption>
          <thead className="bg-surface-sunken text-small font-semibold">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Date
              </th>
              <th scope="col" className="px-3 py-2 text-left">
                Category
              </th>
              <th scope="col" className="px-3 py-2 text-left">
                Note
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
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-line">
                <td className="px-3 py-2 whitespace-nowrap">
                  <Link
                    href="/finance?tab=imports"
                    className="hover:underline"
                    title="Open its import"
                  >
                    {formatDay(t.occurredOn, { today })}
                  </Link>
                </td>
                <td className="px-3 py-2">
                  {t.categoryName}
                  {t.paymentMethod ? (
                    <span className="block text-small text-ink-muted">
                      {METHOD_LABELS[t.paymentMethod]}
                    </span>
                  ) : null}
                </td>
                <td className="max-w-[280px] truncate px-3 py-2 text-ink-muted">{t.note ?? ""}</td>
                <td className="px-3 py-2">
                  <StatusChip tone={CLASS_TONE[t.class]}>{CLASS_LABELS[t.class]}</StatusChip>
                </td>
                <td className="px-3 py-2 text-right">
                  <Money value={signed(t)} signed />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface tablet:hidden">
        {rows.map((t) => (
          <li key={t.id} className="flex items-start justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="text-body font-semibold">{t.categoryName}</p>
              <p className="text-small text-ink-muted">
                {formatDay(t.occurredOn, { today })} · {CLASS_LABELS[t.class]}
                {t.paymentMethod ? ` · ${METHOD_LABELS[t.paymentMethod]}` : ""}
              </p>
              {t.note ? <p className="truncate text-small text-ink-muted">{t.note}</p> : null}
            </div>
            <Money value={signed(t)} signed className="shrink-0" />
          </li>
        ))}
      </ul>
    </>
  );
}
