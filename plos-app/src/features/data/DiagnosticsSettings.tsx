"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { addMonths, formatMonth, formatTime, formatRelativeDay, todayIst } from "@/lib/dates";
import { useAiUsage, useDiagnostics } from "./use-data";

const BACK = (
  <Link
    href="/settings"
    className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
  >
    <ArrowLeft aria-hidden="true" className="size-4" />
    Settings
  </Link>
);

function when(iso: string | null, today: string): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return `${formatRelativeDay(todayIst(d), today)}, ${formatTime(d)}`;
}

const number = (n: number) => n.toLocaleString("en-IN");

/** Settings → Diagnostics (ARCHITECTURE §14): owner-only health of jobs, backups and AI. */
export function DiagnosticsSettings() {
  const diagnostics = useDiagnostics();
  const today = todayIst();
  const d = diagnostics.data;
  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      {BACK}
      <h1 className="text-title font-semibold">Diagnostics</h1>
      {diagnostics.isError ? (
        <Notice tone="danger">Couldn&apos;t load diagnostics. Refresh to try again.</Notice>
      ) : !d ? (
        <p role="status" className="text-body text-ink-muted">
          Loading diagnostics…
        </p>
      ) : (
        <>
          <Card as="section" aria-labelledby="jobs-heading">
            <CardHeader>
              <CardTitle as="h2" id="jobs-heading">
                Scheduled jobs and backups
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 tablet:grid-cols-2">
                <div>
                  <dt className="text-small text-ink-muted">Last tick</dt>
                  <dd className="text-body font-semibold">{when(d.lastTickAt, today)}</dd>
                </div>
                <div>
                  <dt className="text-small text-ink-muted">Last backup</dt>
                  <dd className="text-body font-semibold">{when(d.lastBackupAt, today)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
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
                {number(d.aiUsageThisMonth.tokensIn + d.aiUsageThisMonth.tokensOut)} tokens · about
                US${d.aiUsageThisMonth.costEstimate}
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
    <div className="mx-auto max-w-[720px] space-y-4">
      {BACK}
      <h1 className="text-title font-semibold">AI usage</h1>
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
        <p role="status" className="text-body text-ink-muted">
          Loading AI usage…
        </p>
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
                  <td className="py-2 text-right">{r.costEstimate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
