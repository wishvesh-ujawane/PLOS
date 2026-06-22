"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  useCreateFinanceCategory,
  useUpdateFinanceCategory,
  type FinanceCategory,
  type FinanceCategoryKind,
} from "@/hooks/useFinance";
import type { FinanceCategoryCreateInput } from "@/lib/validations/finance";
import { SWATCHES } from "./formatters";
import { CategoryIcon } from "./CategoriesPanel";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  category?: FinanceCategory;
  defaultKind: FinanceCategoryKind;
}

interface FormState {
  name: string;
  kind: FinanceCategoryKind;
  color: string;
  icon: string;
}

export function CategoryFormDialog({ open, onOpenChange, category, defaultKind }: Props) {
  const isEdit = !!category;
  const [form, setForm] = useState<FormState>({
    name: "",
    kind: defaultKind,
    color: "#64748b",
    icon: "circle",
  });
  const [err, setErr] = useState<string | null>(null);
  const createMut = useCreateFinanceCategory();
  const updateMut = useUpdateFinanceCategory(category?.id ?? "");

  // Kind is locked when opened from a specific column (i.e. always — by the
  // CategoriesPanel UX). We disable the kind select to make this obvious.
  const kindLocked = true;

  useEffect(() => {
    if (!open) return;
    setErr(null);
    if (category) {
      setForm({
        name: category.name,
        kind: category.kind,
        color: category.color,
        icon: category.icon,
      });
    } else {
      setForm({
        name: "",
        kind: defaultKind,
        color: "#64748b",
        icon: "circle",
      });
    }
  }, [open, category, defaultKind]);

  const busy = createMut.isPending || updateMut.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const payload: FinanceCategoryCreateInput = {
      name: form.name.trim(),
      kind: form.kind,
      color: form.color,
      icon: form.icon.trim() || "circle",
    };
    try {
      if (isEdit) {
        await updateMut.mutateAsync(payload);
        toast.success("Category updated");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Category created");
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
      title={isEdit ? "Edit category" : "New category"}
      description={`Used for ${form.kind === "INCOME" ? "income" : "expense"} transactions.`}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="c-name">Name</Label>
          <Input
            id="c-name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder={form.kind === "INCOME" ? "Salary" : "Groceries"}
            required
            autoFocus
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="c-kind">Kind</Label>
          <Select
            id="c-kind"
            value={form.kind}
            disabled={kindLocked}
            onChange={(e) =>
              setForm((f) => ({ ...f, kind: e.target.value as FinanceCategoryKind }))
            }
          >
            <option value="EXPENSE">Expense</option>
            <option value="INCOME">Income</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Color</Label>
          <div className="flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setForm((f) => ({ ...f, color: c }))}
                className={
                  "h-7 w-7 rounded-md border-2 transition " +
                  (form.color.toLowerCase() === c.toLowerCase()
                    ? "border-foreground"
                    : "border-transparent")
                }
                style={{ background: c }}
                aria-label={`Pick color ${c}`}
              />
            ))}
            <Input
              value={form.color}
              onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
              placeholder="#64748b"
              maxLength={7}
              className="ml-1 w-[110px]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="c-icon">Icon (lucide name)</Label>
          <div className="flex items-center gap-2">
            <Input
              id="c-icon"
              value={form.icon}
              onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}
              placeholder="shopping-cart"
            />
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input"
              style={{ background: `${form.color}22` }}
            >
              <CategoryIcon name={form.icon || "circle"} color={form.color} className="h-4 w-4" />
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Any lucide-react icon name (e.g. <code>shopping-cart</code>, <code>plane</code>,
            <code> banknote</code>). Falls back to a circle.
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
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create category"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
