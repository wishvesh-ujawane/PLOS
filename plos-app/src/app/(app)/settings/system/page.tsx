import { SystemPage } from "@/features/settings/SystemPage";
import { SYSTEM_TABS } from "@/features/settings/system-tabs";

export const metadata = { title: "System · Settings · PLOS" };

export default async function System({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <SystemPage tab={SYSTEM_TABS.find((t) => t === tab) ?? "health"} />;
}
