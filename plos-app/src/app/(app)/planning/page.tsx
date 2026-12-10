import { PlanningPage } from "@/features/planning/PlanningPage";
import { isIsoDate, todayIst } from "@/lib/dates";
import { queryKeys } from "@/lib/query";
import { getPageSession } from "@/server/auth/require";
import { getDay } from "@/server/planning/service";
import { Prefetched } from "@/server/prefetch";

export const metadata = { title: "Planning · PLOS" };

export default async function Planning({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const day = date && isIsoDate(date) ? date : todayIst();
  const session = await getPageSession();
  if (!session) return <PlanningPage initialDate={day} />;
  const userId = session.user.id;
  // The day plan, as `GET /api/planning/days/:date` returns it (created from the template once).
  return (
    <Prefetched queries={[{ key: queryKeys.planningDay(day), load: () => getDay(userId, day) }]}>
      <PlanningPage initialDate={day} />
    </Prefetched>
  );
}
