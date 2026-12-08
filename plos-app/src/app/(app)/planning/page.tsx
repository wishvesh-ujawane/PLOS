import { PlanningPage } from "@/features/planning/PlanningPage";
import { isIsoDate, todayIst } from "@/lib/dates";

export const metadata = { title: "Planning · PLOS" };

export default async function Planning({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  return <PlanningPage initialDate={date && isIsoDate(date) ? date : todayIst()} />;
}
