"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useBudgets,
  useFinanceCategories,
  useUpsertBudget,
  useDeleteBudget,
  type Budget,
  type FinanceCategory,
} from "@/hooks/useFinance";
import { CategoryIcon } from "./CategoriesPanel";
import { formatCurrency, istCurrentMonthClient } from "./formatters";
import { cn } from "@/lib/utils";

// We assume INR for budget display — budgets are per-category and Finance
// is single-currency for the budgeting view (per ADL #38 the budget figure
// has no currency column; it implicitly matches the user's reporting ccy).
const BUDGET_CURRENCY = "INR";

export function BudgetsPanel() {
  const [month, setMonth] = useState<string>(istCurrentMonthClient());
  const { data, isLoading, error } = useBudgets(month);
  const { data: categories } = useFinanceCategories({
    kind: "EXPENSE",
    includeArchived: false,
  });

  const budgetsByCat = useMemo(() => {
    const m = new Map<string, Budget>();
    for (const b of data?.items ?? []) m.set(b.categoryId, b);
    return m;
  }, [data?.items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="b-month">Month</Label>
          <Input
            id="b-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || istCurrentMonthClient())}
            className="w-[160px]"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load budgets: {(error as Error).message}
        </div>
      )}

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      )}

      {!isLoading && (categories?.length ?? 0) === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          Create some expense categories first — budgets are per category.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {categories?.map((c) => (
          <BudgetRow
            key={c.id}
            category={c}
            budget={budgetsByCat.get(c.id) ?? null}
            month={month}
          />
        ))}
      </div>
    </div>
  );
}

function BudgetRow({
  category,
  budget,
  month,
}: {
  category: FinanceCategory;
  budget: Budget | null;
  month: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(budget?.amount ?? "");
  const upsertMut = useUpsertBudget();
  const deleteMut = useDeleteBudget();

  const limit = Number(budget?.amount ?? 0);
  const spent = Number(budget?.spent ?? 0);
  const pct = limit > 0 ? Math.min(Math.round((spent / limit) * 100), 200) : 0;

  let barColor = "bg-emerald-500";
  if (pct >= 100) barColor = "bg-red-500";
  else if (pct >= 85) barColor = "bg-amber-500";

  async function save() {
    const amount = draft.trim();
    if (!amount) {
      toast.error("Enter an amount");
      return;
    }
    try {
      await upsertMut.mutateAsync({
        categoryId: category.id,
        monthStart: month,
        amount,
      });
      toast.success("Budget saved");
      setEditing(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove() {
    if (!budget) return;
    if (!confirm(`Remove budget for "${category.name}"?`)) return;
    try {
      await deleteMut.mutateAsync(budget.id);
      toast.success("Budget removed");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
              style={{ background: `${category.color}22` }}
            >
              <CategoryIcon name={category.icon} color={category.color} className="h-4 w-4" />
            </span>
            <span className="truncate text-sm font-medium">{category.name}</span>
          </div>
          {budget && !editing && (
            <Button
              size="icon"
              variant="ghost"
              onClick={remove}
              disabled={deleteMut.isPending}
              aria-label="Remove budget"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-400" />
            </Button>
          )}
        </div>

        {budget && !editing && (
          <>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full rounded-full transition-all", barColor)}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums">
                {formatCurrency(budget.spent, BUDGET_CURRENCY)} /{" "}
                {formatCurrency(budget.amount, BUDGET_CURRENCY)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setDraft(budget.amount);
                  setEditing(true);
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                Edit
              </button>
            </div>
            {pct >= 100 && (
              <div className="text-[11px] text-red-400">
                Over by {formatCurrency(spent - limit, BUDGET_CURRENCY)}
              </div>
            )}
          </>
        )}

        {(editing || !budget) && (
          <div className="flex items-center gap-2">
            <Input
              inputMode="decimal"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={budget ? "" : "Set budget…"}
            />
            <Button
              size="sm"
              onClick={save}
              disabled={upsertMut.isPending || !draft.trim()}
            >
              {budget ? "Save" : "Set"}
            </Button>
            {editing && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setDraft(budget?.amount ?? "");
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
