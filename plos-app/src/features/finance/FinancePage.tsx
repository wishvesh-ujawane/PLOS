"use client";

import Link from "next/link";
import { Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { TabLinks } from "@/components/ui/tabs";
import { BudgetsTab } from "./BudgetsTab";
import { ImportsTab } from "./ImportsTab";
import { InvestmentsTab } from "./InvestmentsTab";
import { OverviewTab } from "./OverviewTab";
import { FINANCE_TABS, TAB_LABELS, financeHref, type FinanceTab } from "./tabs";
import { TransactionsTab } from "./TransactionsTab";

/**
 * Finance (DESIGN §14.5, PRD §7.9): import-only. Spending comes from Finance
 * Clarity CSV exports, plans and balances from the Master Planner.
 */
export function FinancePage({ tab, month }: { tab: FinanceTab; month?: string | undefined }) {
  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="min-w-0 animate-rise space-y-2">
            <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
              Life
            </p>
            <h1 className="text-page font-semibold desktop:text-hero">Finance</h1>
            <p className="text-body text-ink-muted">Spending, budgets, investments and loans.</p>
          </div>
          <p className="mt-1 text-body text-ink-muted">
            From your Finance Clarity exports and Master Planner. Nothing is entered here.
          </p>
        </div>
        <Link href="/finance/import" className={buttonVariants()}>
          <Upload aria-hidden="true" />
          Import
        </Link>
      </div>
      <TabLinks
        label="Finance sections"
        activeHref={financeHref(tab)}
        tabs={FINANCE_TABS.map((t) => ({ href: financeHref(t), label: TAB_LABELS[t] }))}
      />
      {tab === "overview" ? <OverviewTab /> : null}
      {tab === "transactions" ? <TransactionsTab key={month ?? ""} month={month} /> : null}
      {tab === "budgets" ? <BudgetsTab /> : null}
      {tab === "investments" ? <InvestmentsTab /> : null}
      {tab === "imports" ? <ImportsTab /> : null}
    </div>
  );
}
