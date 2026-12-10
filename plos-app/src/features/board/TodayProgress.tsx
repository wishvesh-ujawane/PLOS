"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Flame,
  ListChecks,
  Repeat,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isoWeekday } from "@/lib/planning";
import { useCountUp } from "@/lib/use-count-up";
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

function Tile({
  icon: Icon,
  title,
  href,
  value,
  total,
  label,
  caption,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  href: string;
  value: number;
  total: number;
  /** Accessible name, e.g. "Tasks today: 3 of 5 done". */
  label: string;
  caption: React.ReactNode;
}) {
  const shown = useCountUp(value);
  const ratio = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <li className="lift flex min-w-0 flex-col gap-2 rounded-md border border-line bg-surface-sunken p-3 tablet:p-4">
      <Link
        href={href}
        className="flex min-w-0 items-center gap-1.5 truncate text-small font-semibold text-ink-muted hover:text-ink"
      >
        <Icon aria-hidden={true} className="size-4" />
        {title}
      </Link>
      <p
        role="img"
        aria-label={label}
        className="text-title font-semibold tabular tablet:text-page"
      >
        {total > 0 ? (
          <>
            {shown}
            <span className="text-ink-muted">/{total}</span>
          </>
        ) : (
          "—"
        )}
      </p>
      <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full origin-left rounded-full bg-accent transition-[width] duration-700 ease-[var(--ease-standard)] animate-[plos-grow_900ms_var(--ease-enter)_both]"
          style={{ width: `${ratio * 100}%` }}
        />
      </span>
      <span className="text-small text-ink-muted">{caption}</span>
    </li>
  );
}

/** "Today's progress" on the Board (FR-BRD-10, DESIGN §14.1): three count-up tiles. */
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
        <ul className="stagger grid grid-cols-3 gap-2 tablet:gap-3">
          <Tile
            icon={ListChecks}
            title="Tasks"
            href="/tasks"
            value={tasks.done}
            total={tasks.total}
            label={`Tasks today: ${tasks.done} of ${tasks.total} done`}
            caption={tasks.total > 0 && tasks.done >= tasks.total ? "Complete" : "Done today"}
          />
          <Tile
            icon={CalendarDays}
            title="Day plan"
            href="/planning"
            value={blocks.done}
            total={blocks.total}
            label={`Day plan: ${blocks.done} of ${blocks.total} blocks done`}
            caption="Blocks done"
          />
          <Tile
            icon={Repeat}
            title="Habits"
            href="/habits"
            value={habits.done}
            total={habits.due}
            label={`Habits today: ${habits.done} of ${habits.due} done`}
            caption={
              habits.longestStreak > 0 ? (
                <span className="flex items-center gap-1">
                  <Flame aria-hidden="true" className="size-3.5 text-attention" />
                  {habits.longestStreak}-day streak
                </span>
              ) : habits.due > 0 ? (
                "Check-ins"
              ) : (
                "No check-ins"
              )
            }
          />
        </ul>

        <ul className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-body">
          <li className="flex items-center gap-2">
            {overdue > 0 ? (
              <AlertTriangle aria-hidden="true" className="size-4 text-attention" />
            ) : (
              <Check aria-hidden="true" className="size-4 text-accent" />
            )}
            <span className="text-ink-muted">Overdue</span>
            <Link
              href="/tasks?view=OVERDUE"
              className={cn(
                "font-semibold tabular hover:underline",
                overdue > 0 ? "text-attention" : "text-ink-muted",
              )}
            >
              {overdue > 0 ? plural(overdue, "task") : "None"}
            </Link>
          </li>
          <li className="flex items-center gap-2">
            <span className="text-ink-muted">One Thing</span>
            <span
              className={cn(
                "flex items-center gap-1 font-semibold",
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
          <li>
            <Link
              href="/tasks"
              className="group inline-flex items-center gap-1 font-semibold text-accent"
            >
              All tasks
              <ArrowRight
                aria-hidden="true"
                className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
              />
            </Link>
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
                      <span
                        className="w-full origin-bottom bg-accent animate-[plos-rise_600ms_var(--ease-enter)_both]"
                        style={{ height: `${ratio * 100}%`, animationDelay: `${i * 60}ms` }}
                      />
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
