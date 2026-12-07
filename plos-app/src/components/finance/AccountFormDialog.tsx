"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  useCreateFinanceAccount,
  useUpdateFinanceAccount,
  type FinanceAccount,
  type FinanceAccountKind,
} from "@/hooks/useFinance";
import type { FinanceAccountCreateInput } from "@/lib/validations/finance";
import { ACCOUNT_KIND_LABEL } from "./formatters";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  account?: FinanceAccount;
}

interface FormState {
  name: string;
  kind: FinanceAccountKind;
  currency: string;
  openingBalance: string;
}

const empty: FormState = {
  name: "",
  kind: "CHECKING",
  currency: "INR",
  openingBalance: "0",
};

const KIND_OPTIONS: FinanceAccountKind[] = [
  "CHECKING",
  "SAVINGS",
  "CREDIT_CARD",
  "CASH",
  "INVESTMENT",
  "LOAN",
];

export function AccountFormDialog({ open, onOpenChange, account }: Props) {
  const isEdit = !!account;
  const [form, setForm] = useState<FormState>(empty);
  const [err, setErr] = useState<string | null>(null);
  const createMut = useCreateFinanceAccount();
  const updateMut = useUpdateFinanceAccount(account?.id ?? "");

  useEffect(() => {
    if (!open) return;
    setErr(null);
    if (account) {
      setForm({
        name: account.name,
        kind: account.kind,
        currency: account.currency,
        openingBalance: account.openingBalance,
      });
    } else {
      setForm(empty);
    }
  }, [open, account]);

  const busy = createMut.isPending || updateMut.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const payload: FinanceAccountCreateInput = {
      name: form.name.trim(),
      kind: form.kind,
      currency: form.currency.trim().toUpperCase(),
      openingBalance: form.openingBalance.trim() || "0",
    };
    try {
      if (isEdit) {
        await updateMut.mutateAsync(payload);
        toast.success("Account updated");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Account created");
      }
      onOpenChange(false);
    } catch (e) {
      const msg = (e as Error).message;
      setErr(msg);
      toast.error(msg);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit account" : "New account"}
      description={
        isEdit ? "Update account details." : "Add a bank, card, wallet, or other account."
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="a-name">Name</Label>
          <Input
            id="a-name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="HDFC Savings"
            required
            autoFocus
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="a-kind">Kind</Label>
            <Select
              id="a-kind"
              value={form.kind}
              onChange={(e) =>
                setForm((f) => ({ ...f, kind: e.target.value as FinanceAccountKind }))
              }
            >
              {KIND_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {ACCOUNT_KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="a-ccy">Currency</Label>
            <Input
              id="a-ccy"
              value={form.currency}
              onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
              maxLength={3}
              placeholder="INR"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="a-open">Opening balance</Label>
          <Input
            id="a-open"
            inputMode="decimal"
            value={form.openingBalance}
            onChange={(e) => setForm((f) => ({ ...f, openingBalance: e.target.value }))}
            placeholder="0"
          />
          <p className="text-[11px] text-muted-foreground">
            Use a positive number; for a credit-card balance owed, log it as a separate expense.
          </p>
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
          <Button type="submit" disabled={busy || !form.name.trim()}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create account"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
