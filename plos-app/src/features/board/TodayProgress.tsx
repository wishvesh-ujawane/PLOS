"use client";

import Link from "next/link";
import { CheckCircle2, Circle, Flame } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/progress";
import { isoWeekday } from "@/lib/planning";
import { cn } from "@/lib/utils";

/** Mirrors `BoardProgress` (src/server/board/service.ts, API §7.3). */
export interface BoardProgress {
  tasks: { done: number; total: number };
  overdue: number;
  blocks: { done: number; total: number };
  habits: { done: number; due: number; longestStreak: number };
  habitWeek: Array<{ date: string; done: number; due: number }>;
}

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Today's progress" on the Board (FR-BRD-10, DESIGN §14.1). */
export function TodayProgress({
  progress,
  oneThing,
}: {
  progress: BoardProgress;
  oneThing: { text: string | null; done: boolean };
}) {
  const { tasks, blocks, habits, overdue, habitWeek } = progress;
  const weekDone = habitWeek.reduce((sum, d) => sum + d.done, 0);
  const weekDue = habitWeek.reduce((sum, d) => sum + d.due, 0);

  return (
    <Card as="section" aria-labelledby="progress-card">
      <CardHeader>
        <CardTitle as="h2" id="progress-card">
          Today&apos;s progress
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <ProgressRing
            value={tasks.done}
            total={tasks.total}
            label={`Tasks today: ${tasks.done} of ${tasks.total} done`}
            caption={
              <Link href="/tasks" className="underline-offset-2 hover:underline">
                Tasks
              </Link>
            }
          />
          <ProgressRing
            value={blocks.done}
            total={blocks.total}
            label={`Day plan: ${blocks.done} of ${blocks.total} blocks done`}
            caption={
              <Link href="/planning" className="underline-offset-2 hover:underline">
                Day plan
              </Link>
            }
          />
          <ProgressRing
            value={habits.done}
            total={habits.due}
            label={`Habits today: ${habits.done} of ${habits.due} done`}
            caption={
              <>
                <Link href="/habits" className="underline-offset-2 hover:underline">
                  Habits
                </Link>
                {habits.longestStreak > 0 ? (
                  <span className="flex items-center justify-center gap-1">
                    <Flame aria-hidden="true" className="size-3.5" />
                    {habits.longestStreak}-day streak
                  </span>
                ) : null}
              </>
            }
          />
        </div>

        <ul className="grid gap-2 tablet:grid-cols-2">
          <li className="flex items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2">
            <span className="text-body">Overdue</span>
            <Link
              href="/tasks?view=OVERDUE"
              className={cn(
                "text-body font-semibold tabular hover:underline",
                overdue > 0 ? "text-attention" : "text-ink-muted",
              )}
            >
              {overdue > 0 ? plural(overdue, "task") : "None"}
            </Link>
          </li>
          <li className="flex items-center justify-between gap-2 rounded-md bg-surface-sunken px-3 py-2">
            <span className="text-body">One Thing</span>
            <span
              className={cn(
                "flex items-center gap-1 text-body font-semibold",
                oneThing.done ? "text-accent" : "text-ink-muted",
              )}
            >
              {oneThing.done ? (
                <CheckCircle2 aria-hidden="true" className="size-4" />
              ) : (
                <Circle aria-hidden="true" className="size-4" />
              )}
              {oneThing.done ? "Done" : oneThing.text ? "Not done yet" : "Not set"}
            </span>
          </li>
        </ul>

        {weekDue > 0 ? (
          <div className="space-y-2">
            <h3 id="habit-week" className="text-body font-semibold">
              Habits, last 7 days
            </h3>
            <p className="text-small text-ink-muted">
              {weekDone} of {weekDue} habit check-ins done.
            </p>
            <ol aria-labelledby="habit-week" className="grid grid-cols-7 gap-1">
              {habitWeek.map((d, i) => {
                const last = i === habitWeek.length - 1;
                const ratio = d.due > 0 ? Math.min(1, d.done / d.due) : 0;
                return (
                  <li key={d.date} className="flex flex-col items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="flex h-16 w-full max-w-8 items-end overflow-hidden rounded-sm bg-line"
                    >
                      <span className="w-full bg-accent" style={{ height: `${ratio * 100}%` }} />
                    </span>
                    <span aria-hidden="true" className="text-small text-ink-muted tabular">
                      {d.due > 0 ? `${d.done}/${d.due}` : "–"}
                    </span>
                    <span className={cn("text-small", last && "font-semibold")}>
                      {WEEKDAY[isoWeekday(d.date) - 1]}
                      <span className="sr-only">
                        {d.due > 0 ? `: ${d.done} of ${d.due} done` : ": nothing due"}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
