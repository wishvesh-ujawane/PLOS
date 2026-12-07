"use client";

import { useState } from "react";
import { toast } from "sonner";
import * as Lucide from "lucide-react";
import { Plus, Pencil, Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useFinanceCategories,
  useUpdateFinanceCategory,
  useDeleteFinanceCategory,
  type FinanceCategory,
  type FinanceCategoryKind,
} from "@/hooks/useFinance";
import { CategoryFormDialog } from "./CategoryFormDialog";

/** Resolve a lucide icon by name from the spec (lowercase, hyphenated). Falls back to Circle. */
function resolveIcon(name: string): React.ElementType {
  if (!name) return Lucide.Circle;
  const pascal = name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join("");
  const Mod = Lucide as unknown as Record<string, React.ElementType | undefined>;
  return Mod[pascal] ?? Lucide.Circle;
}

export function CategoryIcon({
  name,
  color,
  className,
}: {
  name: string;
  color?: string;
  className?: string;
}) {
  const Icon = resolveIcon(name);
  return <Icon className={className ?? "h-4 w-4"} style={color ? { color } : undefined} />;
}

export function CategoriesPanel() {
  const { data, isLoading, error } = useFinanceCategories({ includeArchived: true });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceCategory | undefined>(undefined);
  const [defaultKind, setDefaultKind] = useState<FinanceCategoryKind>("EXPENSE");

  function openCreate(kind: FinanceCategoryKind) {
    setEditing(undefined);
    setDefaultKind(kind);
    setOpen(true);
  }
  function openEdit(c: FinanceCategory) {
    setEditing(c);
    setDefaultKind(c.kind);
    setOpen(true);
  }

  const income = (data ?? []).filter((c) => c.kind === "INCOME");
  const expense = (data ?? []).filter((c) => c.kind === "EXPENSE");

  if (error) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
        Failed to load categories: {(error as Error).message}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <CategoryColumn
          title="Income"
          kind="INCOME"
          items={income}
          loading={isLoading}
          onAdd={() => openCreate("INCOME")}
          onEdit={openEdit}
        />
        <CategoryColumn
          title="Expense"
          kind="EXPENSE"
          items={expense}
          loading={isLoading}
          onAdd={() => openCreate("EXPENSE")}
          onEdit={openEdit}
        />
      </div>

      <CategoryFormDialog
        open={open}
        onOpenChange={setOpen}
        category={editing}
        defaultKind={defaultKind}
      />
    </div>
  );
}

function CategoryColumn({
  title,
  kind,
  items,
  loading,
  onAdd,
  onEdit,
}: {
  title: string;
  kind: FinanceCategoryKind;
  items: FinanceCategory[];
  loading: boolean;
  onAdd: () => void;
  onEdit: (c: FinanceCategory) => void;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        <Button size="sm" variant="outline" onClick={onAdd}>
          <Plus className="h-4 w-4" /> New
        </Button>
      </CardHeader>
      <CardContent className="pt-0">
        {loading && (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        )}
        {!loading && items.length === 0 && (
          <div className="rounded-md border border-dashed border-input p-4 text-center text-xs text-muted-foreground">
            No {kind.toLowerCase()} categories yet.
          </div>
        )}
        {!loading && items.length > 0 && (
          <ul className="divide-y divide-border/40">
            {items.map((c) => (
              <CategoryRow key={c.id} category={c} onEdit={onEdit} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function CategoryRow({
  category,
  onEdit,
}: {
  category: FinanceCategory;
  onEdit: (c: FinanceCategory) => void;
}) {
  const updateMut = useUpdateFinanceCategory(category.id);
  const deleteMut = useDeleteFinanceCategory();

  async function toggleArchive() {
    try {
      await updateMut.mutateAsync({ archived: !category.archived });
      toast.success(category.archived ? "Category restored" : "Category archived");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete category "${category.name}"?`)) return;
    try {
      const res = await deleteMut.mutateAsync(category.id);
      if (typeof res === "object" && res !== null && "archived" in res) {
        toast.message("Category archived instead — it's in use.");
      } else {
        toast.success("Category deleted");
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <li
      className={
        "flex items-center justify-between gap-2 py-2 text-sm " +
        (category.archived ? "opacity-60" : "")
      }
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
          style={{ background: `${category.color}22` }}
        >
          <CategoryIcon name={category.icon} color={category.color} className="h-3.5 w-3.5" />
        </span>
        <span className="truncate">{category.name}</span>
        {category.archived && <Badge variant="secondary">Archived</Badge>}
      </div>
      <div className="flex shrink-0 items-center">
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onEdit(category)}
          aria-label="Edit category"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={toggleArchive}
          disabled={updateMut.isPending}
          aria-label={category.archived ? "Restore category" : "Archive category"}
        >
          {category.archived ? (
            <ArchiveRestore className="h-3.5 w-3.5" />
          ) : (
            <Archive className="h-3.5 w-3.5" />
          )}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={onDelete}
          disabled={deleteMut.isPending}
          aria-label="Delete category"
        >
          <Trash2 className="h-3.5 w-3.5 text-red-400" />
        </Button>
      </div>
    </li>
  );
}
