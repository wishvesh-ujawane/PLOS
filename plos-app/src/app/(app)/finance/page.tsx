import { FinancePage } from "@/features/finance/FinancePage";
import { FINANCE_TABS, type FinanceTab } from "@/features/finance/tabs";

export const metadata = { title: "Finance · PLOS" };

export default async function Finance({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const current: FinanceTab = FINANCE_TABS.includes(tab as FinanceTab)
    ? (tab as FinanceTab)
    : "overview";
  return <FinancePage tab={current} />;
}
