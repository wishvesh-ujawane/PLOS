"use client";

import Link from "next/link";
import { AlertTriangle, Bell, Flame, Sparkles, Target, CalendarDays, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useNudges, useDismissNudge, useActOnNudge, type Nudge } from "@/hooks/useNudges";

const ICON_BY_KIND: Record<string, React.ComponentType<{ className?: string }>> = {
  stale_goal: Target,
  broken_streak: Flame,
  overdue_tasks: AlertTriangle,
  empty_plan: CalendarDays,
};

const SEVERITY_STYLES: Record<Nudge["severity"], string> = {
  INFO: "border-sky-500/30 bg-sky-500/5",
  WARN: "border-amber-500/40 bg-amber-500/5",
  ALERT: "border-red-500/40 bg-red-500/5",
};

const SEVERITY_ICON_COLOR: Record<Nudge["severity"], string> = {
  INFO: "text-sky-400",
  WARN: "text-amber-400",
  ALERT: "text-red-400",
};

export function NudgePanel() {
  const { data: nudges, isLoading } = useNudges();
  const dismissMut = useDismissNudge();
  const actMut = useActOnNudge();

  if (isLoading || !nudges || nudges.length === 0) return null;

  return (
    <section className="space-y-2">
      <header className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-muted-foreground">For you ({nudges.length})</h2>
      </header>
      <div className="grid gap-2 md:grid-cols-2">
        {nudges.map((n) => {
          const Icon = ICON_BY_KIND[n.kind] ?? Bell;
          return (
            <article
              key={n.id}
              className={cn(
                "relative rounded-lg border p-3 pr-9 text-sm",
                SEVERITY_STYLES[n.severity],
              )}
            >
              <div className="flex items-start gap-3">
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", SEVERITY_ICON_COLOR[n.severity])} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium leading-tight">{n.title}</p>
                    {n.source === "AI" ? (
                      <Sparkles className="h-3 w-3 text-violet-400" aria-label="AI rephrased" />
                    ) : null}
                  </div>
                  <p className="mt-1 text-muted-foreground leading-snug">{n.body}</p>
                  {n.linkUrl ? (
                    <Link
                      href={n.linkUrl}
                      onClick={() => actMut.mutate(n.id)}
                      className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
                    >
                      Open →
                    </Link>
                  ) : null}
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="absolute right-1 top-1 h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => dismissMut.mutate(n.id)}
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
