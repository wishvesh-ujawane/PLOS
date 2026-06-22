"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Wallet, BarChart3, Receipt, FolderTree, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { MonthSummaryPanel } from "./MonthSummaryPanel";
import { TransactionsPanel } from "./TransactionsPanel";
import { AccountsPanel } from "./AccountsPanel";
import { CategoriesPanel } from "./CategoriesPanel";
import { BudgetsPanel } from "./BudgetsPanel";

type TabId = "summary" | "transactions" | "accounts" | "categories" | "budgets";

const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: "summary", label: "Summary", icon: BarChart3 },
  { id: "transactions", label: "Transactions", icon: Receipt },
  { id: "accounts", label: "Accounts", icon: Wallet },
  { id: "categories", label: "Categories", icon: FolderTree },
  { id: "budgets", label: "Budgets", icon: Target },
];

function isTabId(s: string | null): s is TabId {
  return !!s && TABS.some((t) => t.id === s);
}

export function FinancePage() {
  const router = useRouter();
  const search = useSearchParams();
  const initial = isTabId(search?.get("tab") ?? null) ? (search!.get("tab") as TabId) : "summary";
  const [tab, setTab] = useState<TabId>(initial);

  // Sync URL ?tab= when tab changes (shallow replace; preserves history sanity).
  useEffect(() => {
    const current = search?.get("tab");
    if (current === tab) return;
    const params = new URLSearchParams(Array.from(search?.entries() ?? []));
    params.set("tab", tab);
    router.replace(`/finance?${params.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Finance</h1>
      </div>

      {/* Tab strip — scrolls horizontally on mobile, lays flat on md+ */}
      <div
        className="-mx-1 flex items-center gap-1 overflow-x-auto border-b border-input px-1"
        role="tablist"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-t-md border-b-2 px-3 py-1.5 text-sm transition",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "summary" && <MonthSummaryPanel />}
      {tab === "transactions" && <TransactionsPanel />}
      {tab === "accounts" && <AccountsPanel />}
      {tab === "categories" && <CategoriesPanel />}
      {tab === "budgets" && <BudgetsPanel />}
    </div>
  );
}
