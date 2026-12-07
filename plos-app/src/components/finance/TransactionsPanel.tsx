"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Search,
  ArrowRightLeft,
  TrendingUp,
  TrendingDown,
  Pencil,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  useFinanceAccounts,
  useFinanceCategories,
  useFinanceTransactions,
  useDeleteFinanceTransaction,
  type FinanceTransaction,
  type FinanceTransactionKind,
} from "@/hooks/useFinance";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDateTime, istCurrentMonthClient } from "./formatters";
import { CategoryIcon } from "./CategoriesPanel";
import { TransactionFormDialog } from "./TransactionFormDialog";

const KIND_CHIPS: Array<{ id: FinanceTransactionKind | "ALL"; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "INCOME", label: "Income" },
  { id: "EXPENSE", label: "Expense" },
  { id: "TRANSFER", label: "Transfer" },
];

function monthBounds(month: string): { from: string; to: string } {
  // month = "YYYY-MM"
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const to = `${month}-${String(lastDay).padStart(2, "0")}`;
  return { from, to };
}

export function TransactionsPanel() {
  const [month, setMonth] = useState<string>(istCurrentMonthClient());
  const [accountId, setAccountId] = useState<string>("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [kind, setKind] = useState<FinanceTransactionKind | "ALL">("ALL");
  const [qRaw, setQRaw] = useState("");
  const [q, setQ] = useState("");
  const [skip, setSkip] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | undefined>(undefined);

  // Debounce the search box (300ms).
  useEffect(() => {
    const t = setTimeout(() => setQ(qRaw.trim()), 300);
    return () => clearTimeout(t);
  }, [qRaw]);

  // Reset pagination when filters change.
  useEffect(() => {
    setSkip(0);
  }, [month, accountId, categoryId, kind, q]);

  const { from, to } = monthBounds(month);
  const { data, isLoading, error } = useFinanceTransactions({
    from,
    to,
    accountId: accountId || undefined,
    categoryId: categoryId || undefined,
    kind: kind === "ALL" ? undefined : kind,
    q: q || undefined,
    take: 50,
    skip,
  });

  const { data: accounts } = useFinanceAccounts(false);
  const { data: categories } = useFinanceCategories({ includeArchived: false });

  function openCreate() {
    setEditing(undefined);
    setOpen(true);
  }
  function openEdit(t: FinanceTransaction) {
    setEditing(t);
    setOpen(true);
  }

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[160px_1fr_1fr_auto_auto]">
        <div className="space-y-1">
          <Label htmlFor="tx-month" className="sr-only">
            Month
          </Label>
          <Input
            id="tx-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || istCurrentMonthClient())}
          />
        </div>
        <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">All accounts</option>
          {accounts?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </Select>
        <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">All categories</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.kind === "INCOME" ? "in" : "out"}
            </option>
          ))}
        </Select>
        <div className="relative min-w-[160px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={qRaw}
            onChange={(e) => setQRaw(e.target.value)}
            placeholder="Search notes…"
            className="pl-8"
          />
        </div>
        <Button onClick={openCreate} className="lg:ml-auto">
          <Plus className="h-4 w-4" /> New
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {KIND_CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setKind(c.id)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs transition",
              kind === c.id
                ? "border-primary bg-primary/15 text-primary"
                : "border-input text-muted-foreground hover:text-foreground",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load transactions: {(error as Error).message}
        </div>
      )}

      {!isLoading && data && data.items.length === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          No transactions in this view. Hit <span className="text-foreground">New</span> to log one.
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          {/* Mobile card list */}
          <ul className="space-y-2 md:hidden">
            {data.items.map((t) => (
              <li key={t.id}>
                <TxCard tx={t} onEdit={openEdit} />
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-md border border-input md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2">Note</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {data.items.map((t) => (
                  <TxRow key={t.id} tx={t} onEdit={openEdit} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
            <span>
              Showing {data.items.length} of {data.total}
            </span>
            {data.nextSkip != null && (
              <Button variant="outline" size="sm" onClick={() => setSkip(data.nextSkip!)}>
                Load more
              </Button>
            )}
          </div>
        </>
      )}

      <TransactionFormDialog open={open} onOpenChange={setOpen} transaction={editing} />
    </div>
  );
}

function amountColorClass(kind: FinanceTransactionKind): string {
  if (kind === "INCOME") return "text-emerald-400";
  if (kind === "EXPENSE") return "text-red-400";
  return "text-muted-foreground";
}

function amountPrefix(kind: FinanceTransactionKind): string {
  if (kind === "INCOME") return "+";
  if (kind === "EXPENSE") return "−";
  return "↔ ";
}

function KindIcon({ kind, className }: { kind: FinanceTransactionKind; className?: string }) {
  if (kind === "INCOME") return <TrendingUp className={className} />;
  if (kind === "EXPENSE") return <TrendingDown className={className} />;
  return <ArrowRightLeft className={className} />;
}

function TxCard({
  tx,
  onEdit,
}: {
  tx: FinanceTransaction;
  onEdit: (t: FinanceTransaction) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onEdit(tx)}
      className="block w-full rounded-md border border-input bg-card/40 p-3 text-left transition hover:bg-surface-sunken/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <span
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
            style={{
              background: tx.category ? `${tx.category.color}22` : "rgba(148,163,184,0.15)",
            }}
          >
            {tx.category ? (
              <CategoryIcon name={tx.category.icon} color={tx.category.color} className="h-4 w-4" />
            ) : (
              <KindIcon kind={tx.kind} className="h-4 w-4 text-muted-foreground" />
            )}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">
              {tx.category?.name ?? (tx.kind === "TRANSFER" ? "Transfer" : "Uncategorised")}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {tx.account.name}
              {tx.kind === "TRANSFER" && tx.transferToAccount
                ? ` → ${tx.transferToAccount.name}`
                : ""}
            </div>
            {tx.note && (
              <div className="mt-0.5 truncate text-xs text-muted-foreground">{tx.note}</div>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div
            className={`font-mono text-sm font-semibold tabular-nums ${amountColorClass(tx.kind)}`}
          >
            {amountPrefix(tx.kind)}
            {formatCurrency(tx.amount, tx.currency)}
          </div>
          <div className="text-[11px] text-muted-foreground">{formatDateTime(tx.occurredAt)}</div>
        </div>
      </div>
    </button>
  );
}

function TxRow({
  tx,
  onEdit,
}: {
  tx: FinanceTransaction;
  onEdit: (t: FinanceTransaction) => void;
}) {
  const deleteMut = useDeleteFinanceTransaction();
  async function onDelete(e: React.MouseEvent) {
    e.stopPropagation();
    if (!confirm("Delete this transaction?")) return;
    try {
      await deleteMut.mutateAsync(tx.id);
      toast.success("Transaction deleted");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  return (
    <tr className="hover:bg-surface-sunken/30">
      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
        {formatDateTime(tx.occurredAt)}
      </td>
      <td className="px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            style={{
              background: tx.category ? `${tx.category.color}22` : "rgba(148,163,184,0.15)",
            }}
          >
            {tx.category ? (
              <CategoryIcon
                name={tx.category.icon}
                color={tx.category.color}
                className="h-3.5 w-3.5"
              />
            ) : (
              <KindIcon kind={tx.kind} className="h-3.5 w-3.5 text-muted-foreground" />
            )}
          </span>
          <span className="truncate">
            {tx.category?.name ?? (tx.kind === "TRANSFER" ? "Transfer" : "Uncategorised")}
          </span>
        </div>
      </td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant="outline">{tx.account.name}</Badge>
          {tx.kind === "TRANSFER" && tx.transferToAccount && (
            <>
              <ArrowRightLeft className="h-3 w-3 text-muted-foreground" />
              <Badge variant="outline">{tx.transferToAccount.name}</Badge>
            </>
          )}
        </div>
      </td>
      <td className="max-w-[24ch] truncate px-3 py-2 text-xs text-muted-foreground">
        {tx.note ?? ""}
      </td>
      <td
        className={`whitespace-nowrap px-3 py-2 text-right font-mono text-sm tabular-nums ${amountColorClass(tx.kind)}`}
      >
        {amountPrefix(tx.kind)}
        {formatCurrency(tx.amount, tx.currency)}
      </td>
      <td className="px-3 py-2 text-right">
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onEdit(tx)}
          aria-label="Edit transaction"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onDelete}
          disabled={deleteMut.isPending}
          aria-label="Delete transaction"
        >
          <Trash2 className="h-3.5 w-3.5 text-red-400" />
        </Button>
      </td>
    </tr>
  );
}
