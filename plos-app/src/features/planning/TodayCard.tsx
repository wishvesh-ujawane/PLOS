"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinutes, todayIst } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { KIND_META } from "./kinds";
import { nowAndNext, rangeLabel } from "./timeline";
import { useDay, useNowMinutes } from "./use-planning";

/** Now / Next from today's plan (FR-PLN-07); the Board takes this over in Phase 8. */
export function TodayCard() {
  const today = todayIst();
  const day = useDay(today);
  const nowMin = useNowMinutes(true) ?? 0;
  const blocks = day.data?.blocks ?? [];
  const { now, next } = nowAndNext(blocks, nowMin);
  const upcoming = blocks.filter((b) => !b.containerId && b.endMin > nowMin).slice(0, 6);

  return (
    <Card as="section" aria-labelledby="today-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle as="h2" id="today-card">
          Today
        </CardTitle>
        <Link href="/planning" className="text-small font-semibold text-accent hover:underline">
          Open planner
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {day.isLoading ? null : (
          <>
            <p className="text-body">
              <span className="font-semibold">Now: </span>
              {now ? `${now.title} · until ${formatMinutes(now.endMin)}` : "Free time"}
            </p>
            <p className="text-body text-ink-muted">
              <span className="font-semibold text-ink">Next: </span>
              {next ? `${next.title} · ${formatMinutes(next.startMin)}` : "Nothing else planned"}
            </p>
            {upcoming.length > 0 ? (
              <ul aria-label="Rest of today" className="space-y-1 border-t border-line pt-2">
                {upcoming.map((b) => {
                  const Icon = KIND_META[b.kind].icon;
                  const tasks = blocks.filter((c) => c.containerId === b.id && !c.done).length;
                  return (
                    <li
                      key={b.id}
                      className={cn(
                        "flex items-center gap-2 text-small",
                        b.done && "text-ink-muted line-through",
                      )}
                    >
                      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
                      <span className="tabular text-ink-muted">
                        {rangeLabel(b.startMin, b.endMin)}
                      </span>
                      <span className="truncate">{b.title}</span>
                      {tasks > 0 ? <span className="text-ink-muted">· {tasks} tasks</span> : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
