"use client";

import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { formatDay } from "@/lib/dates";
import { METRIC_AREAS, metricText } from "./metrics-text";
import { useSuccessMetrics, type Metric, type SuccessMetrics } from "./use-metrics";

const STATUS_CHIP = {
  ON_TARGET: { tone: "ok", text: "On target" },
  BELOW: { tone: "attention", text: "Below target" },
  NO_DATA: { tone: "neutral", text: "Not enough data" },
  OUTSIDE: { tone: "neutral", text: "Outside the app" },
} as const;

function WeekStrip({ weeks }: { weeks: NonNullable<Metric["weeks"]> }) {
  if (weeks.length === 0) return null;
  return (
    <p className="text-small text-ink-muted tabular">
      By week: {weeks.map((w) => `W${w.week} ${w.value}${w.complete ? "" : " so far"}`).join(" · ")}
    </p>
  );
}

function windowText(w: SuccessMetrics["window"]): string {
  const range = `${formatDay(w.start, { today: w.today })} to ${formatDay(w.end, { today: w.today })}`;
  return w.finished
    ? `The 8 weeks ran from ${range}. These are the final results.`
    : `Week ${w.week} of 8 · ${range}`;
}

/**
 * Settings → Success metrics (PRD §16, IMPLEMENTATION-PLAN 14.8): how PLOS is
 * doing against its 8-week goals, one row per metric, grouped by area.
 */
export function SuccessMetricsPage() {
  const query = useSuccessMetrics();
  const data = query.data;
  const byKey = new Map(data?.metrics.map((m) => [m.key, m]));
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="Success metrics"
        description="How PLOS is doing against its goals for the first 8 weeks, from the day your account was created."
      />
      {query.isError ? (
        <Notice tone="danger">Couldn&apos;t load the metrics. Refresh to try again.</Notice>
      ) : !data ? (
        <SkeletonRegion label="Loading success metrics" lines={4} />
      ) : (
        <>
          <p className="text-body text-ink">{windowText(data.window)}</p>
          {METRIC_AREAS.map((area) => {
            const id = `metrics-${area.title.toLowerCase().replace(/\W+/g, "-")}`;
            return (
              <Card key={area.title} as="section" aria-labelledby={id}>
                <CardHeader>
                  <CardTitle as="h2" id={id}>
                    {area.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul aria-label={area.title}>
                    {area.keys.map((key) => {
                      const m = byKey.get(key);
                      if (!m) return null;
                      const t = metricText(m);
                      const chip = STATUS_CHIP[m.status];
                      return (
                        <li
                          key={key}
                          className="flex flex-wrap items-start justify-between gap-2 border-t border-line py-3 first:border-t-0"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-body font-semibold">{t.label}</p>
                            <p className="text-small text-ink-muted">Target: {t.target}</p>
                            <p className="text-small text-ink">{t.detail}</p>
                            {m.weeks ? <WeekStrip weeks={m.weeks} /> : null}
                            {t.link ? (
                              <Link
                                href={t.link.href}
                                className="text-small font-semibold text-accent underline-offset-4 hover:underline"
                              >
                                {t.link.text}
                              </Link>
                            ) : null}
                          </div>
                          <StatusChip tone={chip.tone}>{chip.text}</StatusChip>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}
