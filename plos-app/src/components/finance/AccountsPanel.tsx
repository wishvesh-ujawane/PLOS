"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useFinanceAccounts,
  useDeleteFinanceAccount,
  useUpdateFinanceAccount,
  type FinanceAccount,
} from "@/hooks/useFinance";
import { ACCOUNT_KIND_LABEL, formatCurrency } from "./formatters";
import { AccountFormDialog } from "./AccountFormDialog";

export function AccountsPanel() {
  const [showArchived, setShowArchived] = useState(false);
  const { data, isLoading, error } = useFinanceAccounts(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | undefined>(undefined);

  const active = (data ?? []).filter((a) => !a.archived);
  const archived = (data ?? []).filter((a) => a.archived);

  function openCreate() {
    setEditing(undefined);
    setOpen(true);
  }
  function openEdit(a: FinanceAccount) {
    setEditing(a);
    setOpen(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">
          {active.length} active{archived.length > 0 ? ` · ${archived.length} archived` : ""}
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> New account
        </Button>
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Failed to load accounts: {(error as Error).message}
        </div>
      )}

      {!isLoading && active.length === 0 && (
        <div className="rounded-md border border-dashed border-input p-8 text-center text-sm text-muted-foreground">
          No accounts yet. Add one to start tracking money.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {active.map((a) => (
          <AccountCard key={a.id} account={a} onEdit={openEdit} />
        ))}
      </div>

      {archived.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {showArchived ? "Hide" : "Show"} archived ({archived.length})
          </button>
          {showArchived && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {archived.map((a) => (
                <AccountCard key={a.id} account={a} onEdit={openEdit} />
              ))}
            </div>
          )}
        </div>
      )}

      <AccountFormDialog open={open} onOpenChange={setOpen} account={editing} />
    </div>
  );
}

function AccountCard({
  account,
  onEdit,
}: {
  account: FinanceAccount;
  onEdit: (a: FinanceAccount) => void;
}) {
  const updateMut = useUpdateFinanceAccount(account.id);
  const deleteMut = useDeleteFinanceAccount();

  async function toggleArchive() {
    try {
      await updateMut.mutateAsync({ archived: !account.archived });
      toast.success(account.archived ? "Account restored" : "Account archived");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete "${account.name}"? This cannot be undone if it has no transactions.`)) {
      return;
    }
    try {
      const res = await deleteMut.mutateAsync(account.id);
      if (typeof res === "object" && res !== null && "archived" in res) {
        toast.message("Account archived instead — it has transactions.");
      } else {
        toast.success("Account deleted");
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Card className={account.archived ? "opacity-60" : undefined}>
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-medium">{account.name}</span>
            <Badge variant="outline">{ACCOUNT_KIND_LABEL[account.kind] ?? account.kind}</Badge>
            <Badge variant="muted">{account.currency}</Badge>
            {account.archived && <Badge variant="secondary">Archived</Badge>}
          </div>
          <div className="mt-1 font-mono text-base tabular-nums">
            {formatCurrency(account.balance, account.currency)}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Opening: {formatCurrency(account.openingBalance, account.currency)}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => onEdit(account)}
            aria-label="Edit account"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={toggleArchive}
            disabled={updateMut.isPending}
            aria-label={account.archived ? "Restore account" : "Archive account"}
          >
            {account.archived ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={onDelete}
            disabled={deleteMut.isPending}
            aria-label="Delete account"
          >
            <Trash2 className="h-4 w-4 text-red-400" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
