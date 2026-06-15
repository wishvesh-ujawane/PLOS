import { auth } from "@/lib/auth";
import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { NudgePanel } from "@/components/dashboard/NudgePanel";
import { DashboardDayTimeline } from "@/components/dashboard/DashboardDayTimeline";
import { DailyPlanPanel } from "@/components/daily/DailyPlanPanel";

export default async function DashboardPage() {
  const session = await auth();
  const hour = new Date().getHours();
  const greeting =
    hour < 5 ? "Burning the midnight oil" :
    hour < 12 ? "Good morning" :
    hour < 17 ? "Good afternoon" :
    hour < 22 ? "Good evening" : "Winding down";

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">
          {greeting}{session?.user?.name ? `, ${session.user.name}` : ""}.
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Here&apos;s where you stand today.
        </p>
      </header>

      <NudgePanel />
      <DashboardStats />
      <DashboardDayTimeline />
      <DailyPlanPanel />
    </div>
  );
}
