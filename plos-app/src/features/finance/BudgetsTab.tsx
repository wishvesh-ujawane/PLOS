"use client";

import * as React from "react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { todayIst } from "@/lib/dates";
import { formatMoney, toPaise } from "@/lib/money";
import { ApiError, apiFetch } from "@/lib/query";
import {
  CLASS_LABELS,
  useBudgets,
  useCategories,
  useHoldings,
  useRefreshFinance,
  type BudgetLine,
  type Category,
  type FinanceClass,
  type Holdings,
} from "./use-finance";

const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

/** Budgets tab (DESIGN §14.5): planned vs actual per planner line, and category links. */
export function BudgetsTab() {
  const [month, setMonth] = React.useState(todayIst().slice(0, 7));
  const budgets = useBudgets(month);
  return (
    <div className="space-y-5">
      <Field label="Month" className="max-w-[220px]">
        {(p) => (
          <Input
            {...p}
            type="month"
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
          />
        )}
      </Field>
      <QueryRegion
        query={budgets}
        loadingLabel="Loading budgets"
        isEmpty={(lines) => lines.length === 0}
        empty={
          <EmptyState
            title="No plan lines yet"
            description="Budgets come from the Master Planner's income and spending lines. Sync the planner first."
          />
        }
      >
        {(lines) => (
          <div className="grid gap-5 desktop:grid-cols-2">
            <BudgetSection
              title="Spending plan"
              lines={lines.filter((l) => l.section === "OUTFLOW")}
            />
            <BudgetSection
              title="Income plan"
              lines={lines.filter((l) => l.section === "INFLOW")}
            />
          </div>
        )}
      </QueryRegion>
      <CategoriesCard />
    </div>
  );
}

function BudgetSection({ title, lines }: { title: string; lines: BudgetLine[] }) {
  const id = React.useId();
  if (lines.length === 0) return null;
  return (
    <Card as="section" aria-labelledby={id}>
      <CardHeader>
        <CardTitle as="h2" id={id}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {lines.map((l) => {
          const planned = toPaise(l.planned);
          const actual = toPaise(l.actual);
          const over = l.section === "OUTFLOW" && actual > planned;
          return (
            <div key={l.planLineKey} className="space-y-1">
              <p className="flex justify-between gap-2 text-body">
                <span className="font-semibold">{l.name}</span>
                <span className="text-small text-ink-muted">{l.group}</span>
              </p>
              <ProgressBar
                label={l.name}
                value={actual}
                max={planned || 1}
                behind={over}
                valueText={
                  l.categoryIds.length === 0
                    ? `${formatMoney(l.planned)} planned. Link categories below to track it.`
                    : `${formatMoney(l.actual)} of ${formatMoney(l.planned)} · ${
                        over
                          ? `${formatMoney(Math.abs(toPaise(l.difference)) / 100)} over`
                          : `${formatMoney(l.difference)} ${l.section === "OUTFLOW" ? "left" : "to come"}`
                      }`
                }
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

/** Links each category to a plan line (budgets) or a planner goal (goal funding). */
function CategoriesCard() {
  const categories = useCategories();
  const holdings = useHoldings();
  const refresh = useRefreshFinance();
  const [error, setError] = React.useState<string | null>(null);

  async function save(id: string, body: Record<string, unknown>) {
    setError(null);
    try {
      const res = await apiFetch<{ reclassifiedCount: number }>(`/api/finance/categories/${id}`, {
        method: "PATCH",
        body,
      });
      notify(
        res.reclassifiedCount > 0
          ? `Saved. ${res.reclassifiedCount} transactions re-classified`
          : "Saved",
      );
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="categories-card">
      <CardHeader>
        <CardTitle as="h2" id="categories-card">
          Categories
        </CardTitle>
        <p className="text-small text-ink-muted">
          Link each category to a plan line to compare spending with the plan. Savings categories
          can fund a planner goal.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <QueryRegion
          query={categories}
          loadingLabel="Loading categories"
          isEmpty={(rows) => rows.length === 0}
          empty={
            <p className="text-body text-ink-muted">
              Categories are created while mapping your first CSV import, or added here.
            </p>
          }
        >
          {(rows) => (
            <ul className="divide-y divide-line">
              {rows.map((c) => (
                <CategoryRow key={c.id} category={c} plan={holdings.data ?? null} onSave={save} />
              ))}
            </ul>
          )}
        </QueryRegion>
        <AddCategory onAdded={() => void refresh()} />
      </CardContent>
    </Card>
  );
}

function CategoryRow({
  category: c,
  plan,
  onSave,
}: {
  category: Category;
  plan: Holdings | null;
  onSave: (id: string, body: Record<string, unknown>) => void;
}) {
  const lines = plan ? [...plan.outflows, ...plan.inflows] : [];
  return (
    <li className="grid items-end gap-3 py-3 tablet:grid-cols-[1fr_180px_1fr_1fr]">
      <p className="text-body font-semibold">
        {c.name}
        {c.archivedAt ? (
          <span className="text-small font-normal text-ink-muted"> (archived)</span>
        ) : null}
      </p>
      <Field label="Class">
        {(p) => (
          <Select {...p} value={c.class} onChange={(e) => onSave(c.id, { class: e.target.value })}>
            {(Object.keys(CLASS_LABELS) as FinanceClass[]).map((k) => (
              <option key={k} value={k}>
                {CLASS_LABELS[k]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Plan line">
        {(p) => (
          <Select
            {...p}
            value={c.planLineKey ?? ""}
            onChange={(e) => onSave(c.id, { planLineKey: e.target.value || null })}
          >
            <option value="">Not in the plan</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.group})
              </option>
            ))}
          </Select>
        )}
      </Field>
      {c.class === "SAVING_TRANSFER" ? (
        <Field label="Funds goal">
          {(p) => (
            <Select
              {...p}
              value={c.plannerGoalKey ?? ""}
              onChange={(e) => onSave(c.id, { plannerGoalKey: e.target.value || null })}
            >
              <option value="">No goal</option>
              {(plan?.goals ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <span />
      )}
    </li>
  );
}

function AddCategory({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = React.useState("");
  const [cls, setCls] = React.useState<FinanceClass>("SPEND");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const keyFor = useIdempotencyKeys();
  async function add() {
    setSaving(true);
    setError(null);
    try {
      const body = { name, class: cls };
      await apiFetch("/api/finance/categories", {
        method: "POST",
        body,
        idempotencyKey: keyFor(body),
      });
      keyFor.reset();
      setName("");
      notify("Category added");
      onAdded();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className="grid items-end gap-3 border-t border-line pt-3 tablet:grid-cols-[1fr_180px_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void add();
      }}
    >
      <Field label="New category" error={error ?? undefined}>
        {(p) => (
          <Input {...p} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="Class">
        {(p) => (
          <Select {...p} value={cls} onChange={(e) => setCls(e.target.value as FinanceClass)}>
            {(Object.keys(CLASS_LABELS) as FinanceClass[]).map((k) => (
              <option key={k} value={k}>
                {CLASS_LABELS[k]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" variant="secondary" loading={saving}>
        Add
      </Button>
    </form>
  );
}
