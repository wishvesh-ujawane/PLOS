"use client";

import * as React from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { addMonths, formatMonth, formatTime, formatRelativeDay, todayIst } from "@/lib/dates";
import { healthText } from "./health-text";
import { useAiUsage, useDiagnostics, type HealthCheck } from "./use-data";

function when(iso: string | null, today: string): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return `${formatRelativeDay(todayIst(d), today)}, ${formatTime(d)}`;
}

const number = (n: number) => n.toLocaleString("en-IN");

/** The provider doesn't always report a cost; an unknown one is never shown as 0. */
const costText = (u: { costEstimate: string; costMeasured?: boolean }, unit = "") =>
  u.costMeasured ? `${unit}${u.costEstimate}` : "Not measured";

const STATUS_CHIP = {
  OK: { tone: "ok", text: "OK" },
  WARN: { tone: "attention", text: "Needs attention" },
  OFF: { tone: "neutral", text: "Off" },
} as const;

function HealthChecks({ checks, today }: { checks: HealthCheck[]; today: string }) {
  return (
    <Card as="section" aria-labelledby="checks-heading">
      <CardHeader>
        <CardTitle as="h2" id="checks-heading">
          Checks
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul aria-label="Health checks">
          {checks.map((c) => {
            const t = healthText(c, today);
            const chip = STATUS_CHIP[c.status];
            return (
              <li
                key={c.key}
                className="flex flex-wrap items-start justify-between gap-2 border-t border-line py-3 first:border-t-0"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-body font-semibold">{t.label}</p>
                  <p className="text-small text-ink-muted">{t.detail}</p>
                  {t.fix ? <p className="text-small text-ink">{t.fix}</p> : null}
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
}

/**
 * Settings → System health (ARCHITECTURE §14, IMPLEMENTATION-PLAN F10):
 * one row per check with a fix hint, then job failures and AI usage.
 */
export function DiagnosticsSettings() {
  const diagnostics = useDiagnostics();
  const today = todayIst();
  const d = diagnostics.data;
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="System health"
        description="Is everything working? Each check says what to do when it needs attention."
      />
      {diagnostics.isError ? (
        <Notice tone="danger">Couldn&apos;t load system health. Refresh to try again.</Notice>
      ) : !d ? (
        <SkeletonRegion label="Loading system health" lines={3} />
      ) : (
        <>
          <HealthChecks checks={d.checks} today={today} />
          <Card as="section" aria-labelledby="failures-heading">
            <CardHeader>
              <CardTitle as="h2" id="failures-heading">
                Job failures (7 days)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {d.jobFailures.length === 0 ? (
                <p className="text-body text-ink-muted">No failures.</p>
              ) : (
                <ul aria-label="Job failures">
                  {d.jobFailures.map((f) => (
                    <li
                      key={`${f.job}-${f.at}`}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0"
                    >
                      <span className="text-body font-semibold">{f.job}</span>
                      <span className="flex items-center gap-2 text-small text-ink-muted">
                        <StatusChip tone="danger">{f.errorCode ?? "Failed"}</StatusChip>
                        {when(f.at, today)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card as="section" aria-labelledby="ai-heading">
            <CardHeader>
              <CardTitle as="h2" id="ai-heading">
                AI this month
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-body">
                {number(d.aiUsageThisMonth.calls)} calls ·{" "}
                {number(d.aiUsageThisMonth.tokensIn + d.aiUsageThisMonth.tokensOut)} tokens · cost:{" "}
                {costText(d.aiUsageThisMonth, "US$")}
              </p>
              <Link
                href="/settings/ai-usage"
                className="font-semibold text-accent underline-offset-4 hover:underline"
              >
                AI usage by feature
              </Link>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

/** Settings → AI usage (DESIGN §14.13): read-only, by feature and month; no budgets. */
export function AiUsageSettings() {
  const current = todayIst().slice(0, 7);
  const [month, setMonth] = React.useState(current);
  const usage = useAiUsage(month);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(`${current}-01`, -i).slice(0, 7));
  const rows = usage.data?.rows ?? [];
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="AI usage"
        description="AI calls, tokens and cost by feature and month."
      />
      <div className="max-w-[240px]">
        <label htmlFor="usage-month" className="text-small font-semibold text-ink">
          Month
        </label>
        <Select id="usage-month" value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </Select>
      </div>
      {usage.isError ? (
        <Notice tone="danger">Couldn&apos;t load AI usage. Refresh to try again.</Notice>
      ) : !usage.data ? (
        <SkeletonRegion label="Loading AI usage" lines={3} />
      ) : rows.length === 0 ? (
        <p className="text-body text-ink-muted">No AI calls in {formatMonth(month)}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-body">
            <caption className="sr-only">AI usage by feature, {formatMonth(month)}</caption>
            <thead className="text-small text-ink-muted">
              <tr>
                <th scope="col" className="py-2">
                  Feature
                </th>
                <th scope="col" className="py-2 text-right">
                  Calls
                </th>
                <th scope="col" className="py-2 text-right">
                  Tokens in
                </th>
                <th scope="col" className="py-2 text-right">
                  Tokens out
                </th>
                <th scope="col" className="py-2 text-right">
                  Cost (US$)
                </th>
              </tr>
            </thead>
            <tbody className="tabular">
              {rows.map((r) => (
                <tr key={r.feature} className="border-t border-line">
                  <th scope="row" className="py-2 font-normal">
                    {r.feature.replace(/_/g, " ")}
                  </th>
                  <td className="py-2 text-right">{number(r.calls)}</td>
                  <td className="py-2 text-right">{number(r.tokensIn)}</td>
                  <td className="py-2 text-right">{number(r.tokensOut)}</td>
                  <td className="py-2 text-right">{costText(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
