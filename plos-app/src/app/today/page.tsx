import { redirect } from "next/navigation";
import { PlanYourDay } from "@/features/today/PlanYourDay";
import { todayIst } from "@/lib/dates";
import { queryKeys } from "@/lib/query";
import { getPageSession } from "@/server/auth/require";
import { getDay } from "@/server/planning/service";
import { getStart } from "@/server/planning/start";
import { Prefetched } from "@/server/prefetch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan your day · PLOS" };

/** Full screen, outside the app shell (DESIGN §14.4b). Its data is filled in on the server. */
export default async function TodayPage() {
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  const userId = session.user.id;
  const date = todayIst();
  // The day is created first (from its template), as the client's day query would.
  const day = getDay(userId, date);
  day.catch(() => undefined);
  return (
    <Prefetched
      queries={[
        { key: queryKeys.planningDay(date), load: () => day },
        {
          key: queryKeys.planningStart(date),
          load: async () => {
            await day.catch(() => undefined);
            return getStart(userId, date);
          },
        },
      ]}
    >
      <PlanYourDay date={date} />
    </Prefetched>
  );
}
