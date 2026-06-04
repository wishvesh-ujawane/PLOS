import { PageHeader } from "@/components/layout/PageHeader";
import { Card } from "@/components/ui/card";
import { DailyPlanPanel } from "@/components/daily/DailyPlanPanel";
import { CalendarDays } from "lucide-react";

export default function PlanningPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Planning"
        subtitle="Plan the day, review the day."
      />
      <DailyPlanPanel />
      <Card className="flex items-center gap-3 p-4 text-sm text-muted-foreground">
        <CalendarDays className="h-5 w-5 shrink-0 text-plos-career" />
        <div>
          <p className="font-medium text-foreground">Time blocks coming soon</p>
          <p className="mt-0.5 text-xs">
            Drag-to-schedule time blocks linked to projects and tasks are queued for the next sprint.
          </p>
        </div>
      </Card>
    </div>
  );
}
