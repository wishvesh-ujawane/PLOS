"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  useFinanceAccounts,
  useFinanceCategories,
  useCreateFinanceTransaction,
  useUpdateFinanceTransaction,
  type FinanceTransaction,
  type FinanceTransactionKind,
} from "@/hooks/useFinance";
import type {
  FinanceTransactionCreateInput,
  FinanceTransactionUpdateInput,
} from "@/lib/validations/finance";
import { toDateTimeLocal } from "./formatters";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  transaction?: FinanceTransaction;
}

interface FormState {
  kind: FinanceTransactionKind;
  amount: string;
  accountId: string;
  categoryId: string;
  transferToAccountId: string;
  occurredAt: string; // datetime-local string
  note: string;
  tagsRaw: string;
}

function empty(now: Date): FormState {
  return {
    kind: "EXPENSE",
    amount: "",
    accountId: "",
    categoryId: "",
    transferToAccountId: "",
    occurredAt: toDateTimeLocal(now.toISOString()),
    note: "",
    tagsRaw: "",
  };
}

const KIND_TABS: Array<{ id: FinanceTransactionKind; label: string }> = [
  { id: "EXPENSE", label: "Expense" },
  { id: "INCOME", label: "Income" },
  { id: "TRANSFER", label: "Transfer" },
];

export function TransactionFormDialog({ open, onOpenChange, transaction }: Props) {
  const isEdit = !!transaction;
  const [form, setForm] = useState<FormState>(() => empty(new Date()));
  const [err, setErr] = useState<string | null>(null);

  const { data: accounts } = useFinanceAccounts(false);
  const { data: incomeCats } = useFinanceCategories({ kind: "INCOME", includeArchived: false });
  const { data: expenseCats } = useFinanceCategories({ kind: "EXPENSE", includeArchived: false });
  const createMut = useCreateFinanceTransaction();
  const updateMut = useUpdateFinanceTransaction(transaction?.id ?? "");

  useEffect(() => {
    if (!open) return;
    setErr(null);
    if (transaction) {
      setForm({
        kind: transaction.kind,
        amount: transaction.amount,
        accountId: transaction.accountId,
        categoryId: transaction.categoryId ?? "",
        transferToAccountId: transaction.transferToAccountId ?? "",
        occurredAt: toDateTimeLocal(transaction.occurredAt),
        note: transaction.note ?? "",
        tagsRaw: transaction.tags.join(", "),
      });
    } else {
      setForm(empty(new Date()));
    }
  }, [open, transaction]);

  const sourceAccount = useMemo(
    () => accounts?.find((a) => a.id === form.accountId),
    [accounts, form.accountId],
  );

  // For transfers, the destination must (per ADL #38) match the source currency.
  const transferTargets = useMemo(() => {
    if (!accounts || !sourceAccount) return [];
    return accounts.filter(
      (a) => a.id !== sourceAccount.id && a.currency === sourceAccount.currency,
    );
  }, [accounts, sourceAccount]);

  const categoryOptions = form.kind === "INCOME" ? (incomeCats ?? []) : (expenseCats ?? []);

  // When kind changes, clear fields that no longer apply.
  function setKind(kind: FinanceTransactionKind) {
    setForm((f) => ({
      ...f,
      kind,
      categoryId: kind === "TRANSFER" ? "" : f.categoryId,
      transferToAccountId: kind === "TRANSFER" ? f.transferToAccountId : "",
    }));
  }

  // If user changes the source account on a transfer, drop a destination
  // that no longer matches the new currency.
  useEffect(() => {
    if (form.kind !== "TRANSFER") return;
    if (!form.transferToAccountId) return;
    const dest = accounts?.find((a) => a.id === form.transferToAccountId);
    if (!dest) return;
    if (dest.currency !== sourceAccount?.currency) {
      setForm((f) => ({ ...f, transferToAccountId: "" }));
    }
  }, [form.kind, form.transferToAccountId, sourceAccount?.currency, accounts]);

  const busy = createMut.isPending || updateMut.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    const normTags = Array.from(
      new Set(
        form.tagsRaw
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      ),
    );

    const base = {
      accountId: form.accountId,
      categoryId: form.kind === "TRANSFER" ? null : form.categoryId || null,
      kind: form.kind,
      amount: form.amount.trim(),
      occurredAt: form.occurredAt
        ? new Date(form.occurredAt).toISOString()
        : new Date().toISOString(),
      note: form.note.trim() || undefined,
      tags: normTags,
      transferToAccountId: form.kind === "TRANSFER" ? form.transferToAccountId || null : null,
    };

    try {
      if (isEdit && transaction) {
        const payload: FinanceTransactionUpdateInput = base;
        await updateMut.mutateAsync(payload);
        toast.success("Transaction updated");
      } else {
        const payload: FinanceTransactionCreateInput = base as FinanceTransactionCreateInput;
        await createMut.mutateAsync(payload);
        toast.success("Transaction logged");
      }
      onOpenChange(false);
    } catch (e) {
      const msg = (e as Error).message;
      setErr(msg);
      toast.error(msg);
    }
  }

  const currencyPrefix = sourceAccount?.currency ?? "";

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit transaction" : "New transaction"}
      description={
        isEdit ? "Update transaction details." : "Log income, an expense, or a transfer."
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {/* Kind segmented control */}
        <div className="inline-flex w-full overflow-hidden rounded-md border border-input">
          {KIND_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setKind(t.id)}
              className={cn(
                "flex-1 px-3 py-1.5 text-sm transition",
                form.kind === t.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-amount">Amount {currencyPrefix && `(${currencyPrefix})`}</Label>
          <Input
            id="t-amount"
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            placeholder="0.00"
            required
            autoFocus
          />
          <p className="text-[11px] text-muted-foreground">
            Positive number with up to 2 decimals — the sign is set by the kind.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-account">{form.kind === "TRANSFER" ? "From account" : "Account"}</Label>
          <Select
            id="t-account"
            value={form.accountId}
            onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value }))}
            required
          >
            <option value="">Select an account…</option>
            {accounts?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </Select>
        </div>

        {form.kind === "TRANSFER" && (
          <div className="space-y-1.5">
            <Label htmlFor="t-to">To account</Label>
            <Select
              id="t-to"
              value={form.transferToAccountId}
              onChange={(e) => setForm((f) => ({ ...f, transferToAccountId: e.target.value }))}
              required
              disabled={!sourceAccount}
            >
              <option value="">
                {sourceAccount ? "Select a destination…" : "Pick a source first"}
              </option>
              {transferTargets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </Select>
            {sourceAccount && transferTargets.length === 0 && (
              <p className="text-[11px] text-amber-400">
                No other accounts in {sourceAccount.currency}. Transfers are same-currency only.
              </p>
            )}
          </div>
        )}

        {form.kind !== "TRANSFER" && (
          <div className="space-y-1.5">
            <Label htmlFor="t-cat">Category</Label>
            <Select
              id="t-cat"
              value={form.categoryId}
              onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
            >
              <option value="">— Uncategorised —</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="t-when">When</Label>
          <Input
            id="t-when"
            type="datetime-local"
            value={form.occurredAt}
            onChange={(e) => setForm((f) => ({ ...f, occurredAt: e.target.value }))}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-note">Note</Label>
          <Textarea
            id="t-note"
            value={form.note}
            onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            placeholder="Optional context…"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="t-tags">Tags</Label>
          <Input
            id="t-tags"
            value={form.tagsRaw}
            onChange={(e) => setForm((f) => ({ ...f, tagsRaw: e.target.value }))}
            placeholder="comma, separated, lowercase"
          />
        </div>

        {err && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {err}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              !form.amount.trim() ||
              !form.accountId ||
              (form.kind === "TRANSFER" && !form.transferToAccountId)
            }
          >
            {busy ? "Saving…" : isEdit ? "Save changes" : "Log transaction"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
