"use client";

import { todayIst } from "@/lib/dates";
import { WELLNESS_DISCLAIMER } from "@/lib/health";
import { CheckInCard } from "./CheckInCard";
import { CheckupsCard } from "./CheckupsCard";
import { HealthTrends } from "./HealthTrends";
import { MedicinesCard } from "./MedicinesCard";

/**
 * Health (DESIGN §14.7, PRD §7.11): today's check-in on top, then trends,
 * medicines with today's doses and checkups. The wellness line is permanent.
 */
export function HealthPage() {
  const today = todayIst();
  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <div>
        <h1 className="text-title font-semibold">Health</h1>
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
      <p className="text-small text-ink-muted">{WELLNESS_DISCLAIMER}</p>
    </div>
  );
}
