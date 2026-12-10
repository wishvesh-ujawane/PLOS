"use client";

import * as React from "react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart } from "@/components/ui/charts/charts";
import { SegmentedControl } from "@/components/ui/field";
import { Stat } from "@/components/ui/stat";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, formatDay, todayIst } from "@/lib/dates";
import { HEALTH_METRICS, METRIC_LABELS, METRIC_UNITS, type HealthMetric } from "@/lib/health";
import { useTrend } from "./use-health";

/**
 * Trends (DESIGN §14.7, FR-HLT-02): a tab per metric, 7d/30d, a line chart
 * and the average; workouts also show the streak.
 */
export function HealthTrends() {
  const [metric, setMetric] = React.useState<HealthMetric>("SLEEP_HOURS");
  const [days, setDays] = React.useState<"7" | "30">("7");
  const trend = useTrend(metric, days === "7" ? 7 : 30);
  const today = todayIst();
  const span = Number(days);
  const dates = Array.from({ length: span }, (_, i) => addDays(today, i - (span - 1)));
  const unit = METRIC_UNITS[metric];

  return (
    <Card as="section" aria-labelledby="trends-heading">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="trends-heading">
          Trends
        </CardTitle>
        <SegmentedControl
          label="Period"
          value={days}
          onChange={setDays}
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
          ]}
        />
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={metric} onValueChange={(v) => setMetric(v as HealthMetric)}>
          <TabsList aria-label="Metric">
            {HEALTH_METRICS.map((m) => (
              <TabsTrigger key={m} value={m}>
                {METRIC_LABELS[m]}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* The selected tab's panel, so its aria-controls points at a real element. */}
          <TabsContent value={metric} className="mt-4">
            <QueryRegion
              query={trend}
              loadingLabel="Loading the trend"
              isEmpty={(t) => t.points.length === 0}
              empty={
                <p className="text-body text-ink-muted">
                  Nothing logged in the last {days} days. Your check-ins appear here.
                </p>
              }
            >
              {(t) => {
                const byDate = new Map(t.points.map((p) => [p.date, p.value]));
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-6">
                      <Stat
                        label={`Average, ${days} days`}
                        value={
                          t.average !== null ? `${t.average.toLocaleString("en-IN")} ${unit}` : "—"
                        }
                      />
                      {t.streak !== undefined ? (
                        <Stat
                          label="Workout streak"
                          value={`${t.streak} ${t.streak === 1 ? "day" : "days"}`}
                        />
                      ) : null}
                    </div>
                    <LineChart
                      summary={`${METRIC_LABELS[metric]} for the last ${days} days`}
                      categories={dates.map((d) => formatDay(d, { today }))}
                      series={[
                        {
                          name: `${METRIC_LABELS[metric]} (${unit})`,
                          values: dates.map((d) => byDate.get(d) ?? null),
                          kind: "actual",
                        },
                      ]}
                    />
                  </div>
                );
              }}
            </QueryRegion>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
