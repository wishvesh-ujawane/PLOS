import { redirect } from "next/navigation";
import { PlanYourDay } from "@/features/today/PlanYourDay";
import { todayIst } from "@/lib/dates";
import { getPageSession } from "@/server/auth/require";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plan your day · PLOS" };

/** Full screen, outside the app shell (DESIGN §14.4b). */
export default async function TodayPage() {
  const session = await getPageSession();
  if (!session) redirect("/login?reason=expired");
  return <PlanYourDay date={todayIst()} />;
}
