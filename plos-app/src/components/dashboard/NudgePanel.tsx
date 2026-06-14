"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  Flame,
  Sparkles,
  Target,
  Sunrise,
  CalendarDays,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  useNudges,
  useGenerateNudges,
  useDismissNudge,
  useActOnNudge,
  type Nudge,
} from "@/hooks/useNudges";

const LAST_GEN_KEY = "plos.nudges.lastGenDate";

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

const ICON_BY_KIND: Record<Nudge["kind"], React.ComponentType<{ className?: string }>> = {
  STALE_GOAL: Target,
  BROKEN_STREAK: Flame,
  OVERDUE_TASKS: AlertTriangle,
  EMPTY_PLAN: CalendarDays,
  MORNING_BRIEF: Sunrise,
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
  const genMut = useGenerateNudges();
  const dismissMut = useDismissNudge();
  const actMut = useActOnNudge();

  // Self-healing: fire one generate per browser per day. Server is idempotent
  // (dedupes on (kind, entityId)) so this is cheap if cron already ran.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const today = todayKey();
    const last = window.localStorage.getItem(LAST_GEN_KEY);
    if (last === today) return;
    window.localStorage.setItem(LAST_GEN_KEY, today);
    genMut.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading || !nudges || nudges.length === 0) return null;

  return (
    <section className="space-y-2">
      <header className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-muted-foreground">
          For you ({nudges.length})
        </h2>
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
                <Icon
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0",
                    SEVERITY_ICON_COLOR[n.severity],
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium leading-tight">{n.title}</p>
                    {n.source === "AI" ? (
                      <Sparkles
                        className="h-3 w-3 text-violet-400"
                        aria-label="AI rephrased"
                      />
                    ) : null}
                  </div>
                  <p className="mt-1 text-muted-foreground leading-snug">
                    {n.body}
                  </p>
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
