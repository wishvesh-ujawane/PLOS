import { redirect } from "next/navigation";
import { getPageSession } from "@/server/auth/require";
import { needsDayStart } from "@/server/planning/start";
import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { NudgePanel } from "@/components/dashboard/NudgePanel";
import { FocusCard, VisionBoard } from "@/features/focus/FocusAndVisions";
import { TodayCard } from "@/features/planning/TodayCard";
import { formatDateWithWeekday } from "@/lib/utils";

export default async function DashboardPage() {
  const session = await getPageSession();
  // The first visit each day opens "Plan your day" until it's done or skipped (FR-PLN-10).
  if (session && (await needsDayStart(session.user.id))) redirect("/today");
  const hour = new Date().getHours();
  const greeting =
    hour < 5
      ? "Burning the midnight oil"
      : hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : hour < 22
            ? "Good evening"
            : "Winding down";

  // "Monday, 15th June 2026" — IST-aware ordinal date.
  const dateLabel = formatDateWithWeekday(new Date());
  const firstName = session?.user.firstName ?? undefined;

  // Two-column dashboard:
  //   - lg+ : main content (col-span-2) | sticky day-rail (col-span-1)
  //   - md  : single column, day-rail drops below DailyPlanPanel
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Main column ----------------------------------------------------- */}
      <div className="space-y-6 lg:col-span-2">
        {/* Greeting hero — gradient surface so the dashboard feels alive
            instead of starting with plain text. */}
        <section className="relative overflow-hidden rounded-xl border border-primary/15 bg-linear-to-br from-primary/15 via-card to-card p-5 sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/15 blur-3xl"
          />
          <div className="relative">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{dateLabel}</p>
            <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
              {greeting}
              {firstName ? `, ${firstName}` : ""}.
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">Here&apos;s where you stand today.</p>
          </div>
        </section>

        <NudgePanel />
        <DashboardStats />
        {/* Board sections (PRD FR-BRD-05..06); they move to the Board in Phase 8. */}
        <FocusCard />
        <VisionBoard />
      </div>

      {/* Side rail — sticky on lg+, scrolls with the page on smaller screens. */}
      <aside className="lg:col-span-1">
        <div className="lg:sticky lg:top-4">
          <TodayCard />
        </div>
      </aside>
    </div>
  );
}
