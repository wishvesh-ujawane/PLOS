"use client";

import { useToday } from "@/components/layout/use-today";
import { Card, CardContent } from "@/components/ui/card";
import { CoachSteps } from "@/features/approvals/CoachSteps";
import { WELLNESS_DISCLAIMER } from "@/lib/health";
import { CheckInCard } from "./CheckInCard";
import { CheckupsCard } from "./CheckupsCard";
import { HealthTrends } from "./HealthTrends";
import { MedicinesCard } from "./MedicinesCard";
import { useHealthCoach, useRefreshHealth } from "./use-health";

/**
 * Health (DESIGN §14.7, PRD §7.11): today's check-in on top, then trends,
 * medicines with today's doses, checkups and the coach's suggestions, with the
 * permanent wellness line under the coach.
 */
export function HealthPage() {
  const today = useToday();
  const coach = useHealthCoach();
  const refresh = useRefreshHealth();
  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <div>
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">Life</p>
          <h1 className="text-page font-semibold desktop:text-hero">Health</h1>
          <p className="text-body text-ink-muted">Sleep, activity, medicines and checkups.</p>
        </div>
        <p className="mt-1 text-body text-ink-muted">
          A quick daily check-in, your trends, medicines and checkups.
        </p>
      </div>
      <CheckInCard date={today} />
      <HealthTrends />
      <div className="grid gap-4 desktop:grid-cols-2">
        <MedicinesCard />
        <CheckupsCard />
      </div>
      <Card as="div">
        <CardContent className="space-y-3 p-4">
          <CoachSteps
            title="Coach suggestions"
            steps={coach.data?.proposals ?? []}
            suggestUrl="/api/health/coach"
            sourceLabel="Health coach"
            emptyText="Ask the coach for small habit steps based on your last two weeks."
            onChanged={refresh}
          />
          <p className="text-small text-ink-muted">{WELLNESS_DISCLAIMER}</p>
        </CardContent>
      </Card>
    </div>
  );
}
