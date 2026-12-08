"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Flame, Target, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Donut } from "@/components/dashboard/Donut";
import { MiniBarChart, type BarDatum } from "@/components/dashboard/MiniBarChart";
import { useTaskList } from "@/features/tasks/use-tasks";
import { addDays, todayIst } from "@/lib/dates";
import { useHabitList, useHabitLogs } from "@/features/habits/use-habits";
import { useProjectList } from "@/features/projects/use-projects";
import { cn } from "@/lib/utils";

const STALL_DAYS = 14;

/**
 * Dashboard stat grid — turns flat counters into engaging visual cards:
 *   - Tasks today / Habits today: SVG donut showing completion ratio
 *   - Overdue tasks / Stalled projects: large headline with severity tint
 *   - Habits this week: 7-day SVG bar chart of completion counts
 *
 * Charts are pure inline SVG (Donut, MiniBarChart) so we don't pull in a
 * charting dependency. Each card has a subtle accent gradient + a hover
 * lift to feel less static.
 */
export function DashboardStats() {
  const todayList = useTaskList("TODAY");
  const doneList = useTaskList("DONE");
  const overdueList = useTaskList("OVERDUE");
  const tLoad = todayList.isLoading || doneList.isLoading;
  const today = todayIst();
  const doneToday =
    doneList.data?.pages[0]?.items.filter(
      (t) => t.completedAt && todayIst(new Date(t.completedAt)) === today,
    ) ?? [];
  const openToday = todayList.data?.pages[0]?.items ?? [];
  const overdueTasks = overdueList.data?.pages[0]?.items;
  const habitList = useHabitList();
  const habitLogs = useHabitLogs(addDays(todayIst(), -6), todayIst());
  const hLoad = habitList.isLoading;
  const projectList = useProjectList();
  const pLoad = projectList.isLoading;
  const projects = projectList.data?.items.filter((p) => p.stage === "FOCUS" || p.stage === "LIVE");

  const tasksDone = doneToday.length;
  const tasksTotal = openToday.length + doneToday.length;

  const habits = habitList.data ?? [];
  const logs = habitLogs.data;
  // Newest first, like the v1 response; reversed below for the chart.
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const habitsDone = habits.filter((h) => h.doneToday).length;
  const longestStreak = habits.reduce((max, h) => Math.max(max, h.streak), 0);

  // For each of the last N dates (oldest → today), count how many habits were
  // completed on that date. The API returns `days` newest-first, so reverse
  // for the chart to read left-to-right chronologically.
  const weekBars: BarDatum[] = (() => {
    if (!days.length || !habits.length) return [];
    const ordered = [...days].reverse();
    const todayIso = ordered[ordered.length - 1];
    return ordered.map((iso) => {
      const done = (logs ?? []).filter((l) => l.date === iso).length;
      const dt = new Date(iso + "T00:00:00Z");
      const label = dt.toLocaleDateString("en-GB", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
      });
      return {
        label,
        value: done,
        caption: habits.length ? `${done}/${habits.length}` : undefined,
        highlight: iso === todayIso,
      };
    });
  })();

  const now = Date.now();
  const stalled = (projects ?? []).filter(
    (p) => now - new Date(p.updatedAt).getTime() > STALL_DAYS * 86_400_000,
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {/* Tasks today — donut */}
      <Card className="group overflow-hidden border-primary/15 bg-linear-to-br from-primary/10 via-card to-card transition-transform duration-200 hover:-translate-y-0.5">
        <CardHeader className="pb-1">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <Target className="h-4 w-4 text-primary" /> Today&apos;s tasks
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-3 pt-2">
          {tLoad ? (
            <Skeleton className="h-20 w-20 rounded-full" />
          ) : (
            <Donut
              value={tasksDone}
              total={tasksTotal}
              caption="done"
              accent="text-primary"
              size={88}
              thickness={8}
            />
          )}
          <Link href="/tasks" className="text-xs font-medium text-primary hover:underline">
            Open →
          </Link>
        </CardContent>
      </Card>

      {/* Overdue — big number */}
      <Card
        className={cn(
          "group overflow-hidden transition-transform duration-200 hover:-translate-y-0.5",
          (overdueTasks?.length ?? 0) > 0
            ? "border-rose-500/20 bg-linear-to-br from-rose-500/12 via-card to-card"
            : "border-emerald-500/20 bg-linear-to-br from-emerald-500/8 via-card to-card",
        )}
      >
        <CardHeader className="pb-1">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <AlertTriangle
              className={cn(
                "h-4 w-4",
                (overdueTasks?.length ?? 0) > 0 ? "text-rose-400" : "text-emerald-400",
              )}
            />{" "}
            Overdue
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p
            className={cn(
              "text-4xl font-semibold leading-none",
              (overdueTasks?.length ?? 0) > 0 ? "text-rose-200" : "text-emerald-300",
            )}
          >
            {overdueTasks?.length ?? 0}
          </p>
          <Link
            href="/tasks"
            className="mt-2 inline-block text-xs text-muted-foreground hover:text-foreground"
          >
            {(overdueTasks?.length ?? 0) > 0 ? "Catch up →" : "All clear ✓"}
          </Link>
        </CardContent>
      </Card>

      {/* Habits today — donut */}
      <Card className="group overflow-hidden border-emerald-500/20 bg-linear-to-br from-emerald-500/10 via-card to-card transition-transform duration-200 hover:-translate-y-0.5">
        <CardHeader className="pb-1">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Habits today
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-3 pt-2">
          {hLoad ? (
            <Skeleton className="h-20 w-20 rounded-full" />
          ) : (
            <Donut
              value={habitsDone}
              total={habits.length}
              caption="done"
              accent="text-emerald-400"
              size={88}
              thickness={8}
            />
          )}
          <div className="text-right">
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Flame className="h-3 w-3 text-amber-400" /> {longestStreak}d
            </p>
            <Link
              href="/habits"
              className="mt-1 block text-xs font-medium text-emerald-400 hover:underline"
            >
              Open →
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Stalled projects — big number */}
      <Card
        className={cn(
          "group overflow-hidden transition-transform duration-200 hover:-translate-y-0.5",
          stalled.length > 0
            ? "border-amber-500/20 bg-linear-to-br from-amber-500/12 via-card to-card"
            : "border-emerald-500/20 bg-linear-to-br from-emerald-500/8 via-card to-card",
        )}
      >
        <CardHeader className="pb-1">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <AlertTriangle
              className={cn("h-4 w-4", stalled.length > 0 ? "text-amber-400" : "text-emerald-400")}
            />{" "}
            Stalled projects
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pLoad ? (
            <Skeleton className="h-10 w-16" />
          ) : (
            <>
              <p
                className={cn(
                  "text-4xl font-semibold leading-none",
                  stalled.length > 0 ? "text-amber-200" : "text-emerald-300",
                )}
              >
                {stalled.length}
              </p>
              {stalled.length > 0 ? (
                <Link
                  href="/projects"
                  className="mt-2 inline-block text-xs font-medium text-amber-400 hover:underline"
                >
                  Revisit →
                </Link>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">All moving ✓</p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Week bar chart — spans full row */}
      <Card className="sm:col-span-2 lg:col-span-4 overflow-hidden border-violet-500/15 bg-linear-to-br from-violet-500/8 via-card to-card">
        <CardHeader className="pb-1">
          <CardTitle className="inline-flex items-center gap-2 text-sm">
            <TrendingUp className="h-4 w-4 text-violet-400" /> Habits this week
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-2">
          {hLoad ? (
            <Skeleton className="h-24 w-full" />
          ) : weekBars.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No habits yet —{" "}
              <Link href="/habits" className="text-violet-400 hover:underline">
                add one to start tracking
              </Link>
              .
            </p>
          ) : (
            <MiniBarChart data={weekBars} accent="text-violet-400" height={96} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
