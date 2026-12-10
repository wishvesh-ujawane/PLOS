/** Finance tabs (DESIGN §14.5); shared by the server page and the client page. */
export const FINANCE_TABS = [
  "overview",
  "transactions",
  "budgets",
  "investments",
  "imports",
] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number];

export const TAB_LABELS: Record<FinanceTab, string> = {
  overview: "Overview",
  transactions: "Transactions",
  budgets: "Budgets",
  investments: "Investments & loans",
  imports: "Imports",
};

export const financeHref = (tab: FinanceTab) =>
  tab === "overview" ? "/finance" : `/finance?tab=${tab}`;
