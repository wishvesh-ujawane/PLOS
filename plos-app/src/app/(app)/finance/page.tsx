import { FinancePage } from "@/features/finance/FinancePage";
import { FINANCE_TABS, type FinanceTab } from "@/features/finance/tabs";

export const metadata = { title: "Finance · PLOS" };

export default async function Finance({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; month?: string }>;
}) {
  const { tab, month } = await searchParams;
  const current: FinanceTab = FINANCE_TABS.includes(tab as FinanceTab)
    ? (tab as FinanceTab)
    : "overview";
  // A search result names the month of its transaction.
  const asked = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  return <FinancePage tab={current} month={asked} />;
}
