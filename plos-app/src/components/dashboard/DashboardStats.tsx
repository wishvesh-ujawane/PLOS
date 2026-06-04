"use client";

import Link from "next/link";
import { CheckCircle2, AlertTriangle, Flame, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTasks } from "@/hooks/useTasks";
import { useHabits } from "@/hooks/useHabits";
import { useProjects } from "@/hooks/useProjects";

const STALL_DAYS = 14;

export function DashboardStats() {
  const { data: todayTasks, isLoading: tLoad } = useTasks({ view: "TODAY" });
  const { data: overdueTasks } = useTasks({ view: "OVERDUE" });
  const { data: habitsData, isLoading: hLoad } = useHabits(1);
  const { data: projects, isLoading: pLoad } = useProjects({ status: "ACTIVE" });

  const tasksDone = todayTasks?.filter((t) => t.completed).length ?? 0;
  const tasksTotal = todayTasks?.length ?? 0;

  const habitsToday = habitsData?.habits ?? [];
  const habitsDone = habitsToday.filter((h) => h.completedToday).length;
  const longestStreak = habitsToday.reduce((max, h) => Math.max(max, h.streak), 0);

  const now = Date.now();
  const stalled = (projects ?? []).filter(
    (p) => now - new Date(p.updatedAt).getTime() > STALL_DAYS * 86_400_000,
  );

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <Target className="h-4 w-4 text-primary" /> Today&apos;s tasks
          </CardTitle>
        </CardHeader>
        <CardContent>
          {tLoad ? (
            <Skeleton className="h-8 w-20" />
          ) : (
            <>
              <p className="text-3xl font-semibold">
                {tasksDone}
                <span className="text-muted-foreground text-lg"> / {tasksTotal}</span>
              </p>
              <Link href="/tasks" className="text-xs text-primary hover:underline">
                Open tasks →
              </Link>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-red-400" /> Overdue
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold">{overdueTasks?.length ?? 0}</p>
          <Link href="/tasks" className="text-xs text-muted-foreground hover:text-foreground">
            View overdue →
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Habits today
          </CardTitle>
        </CardHeader>
        <CardContent>
          {hLoad ? (
            <Skeleton className="h-8 w-20" />
          ) : (
            <>
              <p className="text-3xl font-semibold">
                {habitsDone}
                <span className="text-muted-foreground text-lg"> / {habitsToday.length}</span>
              </p>
              <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Flame className="h-3 w-3 text-amber-400" /> longest streak {longestStreak}d
              </p>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-amber-400" /> Stalled projects
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pLoad ? (
            <Skeleton className="h-8 w-20" />
          ) : (
            <>
              <p className="text-3xl font-semibold">{stalled.length}</p>
              {stalled.length > 0 ? (
                <Link href="/projects" className="text-xs text-amber-400 hover:underline">
                  Revisit →
                </Link>
              ) : (
                <p className="text-xs text-muted-foreground">All moving ✓</p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
